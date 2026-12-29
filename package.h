#import <zstd.h>
#import <CommonCrypto/CommonDigest.h>

// Anki's MediaEntries protobuf contains one nested record per numeric ZIP entry.
// Never use the original media names as filesystem paths.
typedef struct { const uint8_t *p, *end; } Cursor;
static BOOL varint(Cursor *r, uint64_t *value) {
    *value=0;
    for(int shift=0;shift<=63 && r->p<r->end;shift+=7) {
        uint8_t b=*r->p++;
        if(shift==63 && b>1)return NO;
        *value|=(uint64_t)(b&127)<<shift;
        if(!(b&128))return YES;
    }
    return NO;
}
static BOOL slice(Cursor *r,Cursor *out) {
    uint64_t n;
    if(!varint(r,&n)||n>(uint64_t)(r->end-r->p))return NO;
    out->p=r->p;out->end=r->p+n;r->p+=n;
    return YES;
}
static NSDictionary *manifest(NSData *bytes,NSDictionary *sizes,NSDictionary *hashes) {
    if(!bytes)return nil;
    if(!bytes.length)return sizes.count?nil:@{};
    Cursor r={bytes.bytes,(const uint8_t *)bytes.bytes+bytes.length};
    NSMutableDictionary *names=[NSMutableDictionary dictionary];
    NSUInteger index=0;
    while(r.p<r.end) {
        uint64_t key;
        Cursor item;
        if(!varint(&r,&key)||key!=10||!slice(&r,&item))return nil;
        NSString *name=nil;
        NSData *digest=nil;
        uint64_t size=0,number=index++;
        while(item.p<item.end) {
            if(!varint(&item,&key))return nil;
            if((key&7)==2) {
                Cursor data;
                if(!slice(&item,&data))return nil;
                if(key==10)name=[[NSString alloc] initWithBytes:data.p length:data.end-data.p encoding:NSUTF8StringEncoding];
                if(key==26)digest=[NSData dataWithBytes:data.p length:data.end-data.p];
            }else if((key&7)==0) {
                uint64_t v;
                if(!varint(&item,&v))return nil;
                if(key==16)size=v;
                if(key==2040)number=v;
            }else return nil;
        }
        NSString *idString=@(number).stringValue;
        if(!name.length||names[name]||![sizes[idString] isEqual:@(size)]||![digest isEqual:hashes[idString]])return nil;
        names[name]=idString;
    }
    return names.count==sizes.count?names:nil;
}
static NSData *unpack(NSData *src,NSUInteger limit) {
    ZSTD_DStream *stream=ZSTD_createDStream();
    if(!stream)return nil;
    ZSTD_inBuffer input={src.bytes,src.length,0};
    NSMutableData *output=[NSMutableData data];
    char block[65536];
    size_t result=ZSTD_DCtx_setParameter(stream,ZSTD_d_windowLogMax,27);
    if(!ZSTD_isError(result))do {
        ZSTD_outBuffer out={block,sizeof block,0};
        size_t start=input.pos;
        result=ZSTD_decompressStream(stream,&out,&input);
        if(ZSTD_isError(result)||out.pos>limit-output.length||(!out.pos&&input.pos==start)) {
            output=nil;break;
        }
        [output appendBytes:block length:out.pos];
    }while(result||input.pos<input.size);
    ZSTD_freeDStream(stream);
    return ZSTD_isError(result)?nil:output;
}
static NSDictionary *extractPackage(NSURL *url, NSURL *dir) {
    NSMutableSet *entries=[NSMutableSet set];
    NSMutableDictionary *sizes=[NSMutableDictionary dictionary],*hashes=[NSMutableDictionary dictionary];
    BOOL modern=NO;
    NSUInteger total=0;
    // Scan headers first. The legacy placeholder and the actual database may appear in any order.
    for(int pass=0;pass<2;pass++) {
        struct archive *a=archive_read_new();
        archive_read_support_format_zip(a);
        @try {
            if(archive_read_open_filename(a,url.fileSystemRepresentation,65536)!=0)
                return @{@"error":@"Cannot open this file as an Anki package."};
            struct archive_entry *entry;
            int status;
            while((status=archive_read_next_header(a,&entry))==0) @autoreleasepool {
                const char *path=archive_entry_pathname(entry);
                NSString *name=path?[NSString stringWithUTF8String:path]:nil;
                BOOL media=numeric(name);
                if(!media&&![@[@"collection.anki2",@"collection.anki21",@"collection.anki21b",@"media"] containsObject:name])continue;
                if(!pass) {
                    if([entries containsObject:name]||entries.count>=100000)return @{@"error":@"Duplicate entry or too many files in this deck."};
                    [entries addObject:name];
                    continue;
                }
                if(modern&&!media&&![name isEqual:@"media"]&&![name isEqual:@"collection.anki21b"])continue;
                NSMutableData *raw=[NSMutableData data];
                const NSUInteger cap=128UL*1024*1024;
                char buf[65536]; ssize_t n;
                while((n=archive_read_data(a,buf,sizeof buf))>0) {
                    if(raw.length+n>cap)return @{@"error":@"A package entry exceeds 128 MB."};
                    [raw appendBytes:buf length:n];
                }
                if(n<0)return @{@"error":@"Damaged ZIP entry. Export the deck again."};
                NSData *data=modern?unpack(raw,cap):raw;
                if(!data)return @{@"error":@"Damaged Zstandard data or expanded file exceeds 128 MB."};
                total+=data.length;
                if(total>1024UL*1024*1024)return @{@"error":@"The expanded deck exceeds 1 GB."};
                NSError *error=nil;
                if(![data writeToURL:[dir URLByAppendingPathComponent:name] options:0 error:&error])
                    return @{@"error":error.localizedDescription?:@"Cannot save media."};
                if(media) {
                    sizes[name]=@(data.length);
                    if(modern) {
                        unsigned char hash[CC_SHA1_DIGEST_LENGTH];
                        CC_SHA1(data.bytes,(CC_LONG)data.length,hash);
                        hashes[name]=[NSData dataWithBytes:hash length:sizeof hash];
                    }
                }
            }
            if(status!=1)return @{@"error":@"The package is incomplete or damaged."};
        } @finally {archive_read_free(a);}
        modern=[entries containsObject:@"collection.anki21b"];
    }
    NSString *database=modern?@"collection.anki21b":[entries containsObject:@"collection.anki21"]?@"collection.anki21":@"collection.anki2";
    if(![entries containsObject:database])return @{@"error":@"No Anki database found."};
    NSURL *mapURL=[dir URLByAppendingPathComponent:@"media"];
    NSData *bytes=[NSData dataWithContentsOfURL:mapURL];
    NSDictionary *names=nil;
    if(modern)names=manifest(bytes,sizes,hashes);
    else {
        NSDictionary *map=bytes?json(bytes):@{};
        if([map isKindOfClass:NSDictionary.class]) {
            NSMutableDictionary *legacy=[NSMutableDictionary dictionary];
            for(NSString *key in map) {
                if(!numeric(key)||!sizes[key]||![map[key] isKindOfClass:NSString.class])return @{@"error":@"Incomplete legacy media index."};
                legacy[map[key]]=key;
            }
            names=legacy;
        }
    }
    if(!names)return @{@"error":@"Media verification failed. Check the original export."};
    [fm removeItemAtURL:mapURL error:nil];
    return @{@"database":database,@"media":names};
}
