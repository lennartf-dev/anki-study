#import <AVFoundation/AVFoundation.h>
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <sqlite3.h>

// libarchive's public streaming API. macOS ships the library without headers.
struct archive; struct archive_entry;
extern struct archive *archive_read_new(void);
extern int archive_read_support_format_zip(struct archive *);
extern int archive_read_open_filename(struct archive *,const char *,size_t);
extern int archive_read_next_header(struct archive *,struct archive_entry **);
extern const char *archive_entry_pathname(struct archive_entry *);
extern ssize_t archive_read_data(struct archive *,void *,size_t);
extern int archive_read_free(struct archive *);

static NSURL *root;
static NSFileManager *fm;
static id json(NSData *data) {
    return data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
}
static NSString *column(sqlite3_stmt *s,int i) {
    const unsigned char *v=sqlite3_column_text(s,i);
    return v ? ([NSString stringWithUTF8String:(const char *)v] ?: @"") : @"";
}
static BOOL numeric(NSString *s) {
    return s.length && [s rangeOfCharacterFromSet:NSCharacterSet.decimalDigitCharacterSet.invertedSet].location==NSNotFound;
}
#import "package.h"

static NSDictionary *readPackage(NSURL *url, NSURL *dir) {
    NSDictionary *contents=extractPackage(url,dir);
    if(contents[@"error"])return contents;
    NSURL *db=[dir URLByAppendingPathComponent:contents[@"database"]];
    BOOL modern=[contents[@"database"] isEqual:@"collection.anki21b"];
    sqlite3 *conn=NULL;
    sqlite3_stmt *s=NULL;
    NSMutableArray *cards=[NSMutableArray array];
    NSDictionary *decks=nil;
    int rc=SQLITE_ERROR;
    // Exported databases are standalone snapshots, sometimes with a WAL-mode header.
    NSString *uri=[db.absoluteString stringByAppendingString:@"?immutable=1"];
    if(sqlite3_open_v2(uri.UTF8String,&conn,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI,NULL)==SQLITE_OK) {
        sqlite3_exec(conn,"pragma trusted_schema=off",NULL,NULL,NULL);
        NSMutableDictionary *layouts=[NSMutableDictionary dictionary];
        if(modern) {
            NSMutableDictionary *sections=[NSMutableDictionary dictionary];
            if(sqlite3_prepare_v2(conn,"SELECT id,name FROM decks NOT INDEXED",-1,&s,NULL)==SQLITE_OK) {
                while(sqlite3_step(s)==SQLITE_ROW)
                    sections[column(s,0)]=@{@"name":[column(s,1) stringByReplacingOccurrencesOfString:@"\x1f" withString:@"::"]};
            }
            sqlite3_finalize(s);
            decks=sections;
            if(sqlite3_prepare_v2(conn,"SELECT ntid,name FROM fields ORDER BY ntid,ord",-1,&s,NULL)==SQLITE_OK) {
                while(sqlite3_step(s)==SQLITE_ROW) {
                    NSString *mid=column(s,0);
                    if(!layouts[mid])layouts[mid]=[NSMutableArray array];
                    [layouts[mid] addObject:column(s,1)];
                }
            }
            sqlite3_finalize(s);
        } else {
            if(sqlite3_prepare_v2(conn,"SELECT decks FROM col LIMIT 1",-1,&s,NULL)==SQLITE_OK && sqlite3_step(s)==SQLITE_ROW)
                decks=json([column(s,0) dataUsingEncoding:NSUTF8StringEncoding]);
            sqlite3_finalize(s);
        }
        const char *sql="SELECT c.did,c.ord,n.flds,n.id,n.tags,n.mid FROM cards c JOIN notes n ON n.id=c.nid ORDER BY c.id";
        if(sqlite3_prepare_v2(conn,sql,-1,&s,NULL)==SQLITE_OK) {
            while((rc=sqlite3_step(s))==SQLITE_ROW) {
                NSArray *fields=[column(s,2) componentsSeparatedByString:@"\x1f"];
                NSString *section=decks[column(s,0)][@"name"] ?: @"";
                if(modern&&!section.length){rc=SQLITE_ERROR;break;}
                NSString *layout=[layouts[column(s,5)] componentsJoinedByString:@","]?:@"";
                [cards addObject:@{@"section":section,@"layout":layout,@"ord":@(sqlite3_column_int(s,1)),@"fields":fields,@"note":column(s,3),@"tags":[[column(s,4) componentsSeparatedByString:@" "] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"length > 0"]],@"marked":@([column(s,4).lowercaseString containsString:@" marked "])}];
            }
        }
        sqlite3_finalize(s);
    }
    if(rc!=SQLITE_DONE)fprintf(stderr,"Read error %d %s %lu decks %lu cards\n",rc,sqlite3_errmsg(conn),(unsigned long)decks.count,(unsigned long)cards.count);
    sqlite3_close(conn);
    [fm removeItemAtURL:db error:nil];
    [fm removeItemAtURL:[dir URLByAppendingPathComponent:@"collection.anki2"] error:nil];
    if(rc!=SQLITE_DONE || !cards.count) return nil;
    return @{@"name":url.lastPathComponent.stringByDeletingPathExtension,@"cards":cards,@"media":contents[@"media"],@"id":dir.lastPathComponent};
}

// An early release wrote failed import replies into the deck array.
// Only remove that exact record shape and preserve the original before migration.
static BOOL failedImport(id item) {
    if(![item isKindOfClass:NSDictionary.class] || ![item[@"error"] isKindOfClass:NSString.class])return NO;
    return [item count]==1 || ([item count]==2 && [item[@"history"] isEqual:@{}]);
}
static BOOL validLibrary(id items) {
    if(![items isKindOfClass:NSArray.class])return NO;
    for(id d in items) {
        if(![d isKindOfClass:NSDictionary.class] || d[@"error"] ||
           ![d[@"cards"] isKindOfClass:NSArray.class] ||
           ![d[@"history"] isKindOfClass:NSDictionary.class] ||
           ![d[@"media"] isKindOfClass:NSDictionary.class] ||
           ![d[@"name"] isKindOfClass:NSString.class] ||
           ![d[@"id"] isKindOfClass:NSString.class])return NO;
        for(id card in d[@"cards"]) {
            if(![card isKindOfClass:NSDictionary.class] ||
               ![card[@"fields"] isKindOfClass:NSArray.class] || ![card[@"fields"] count])return NO;
        }
    }
    return YES;
}
static NSArray *readLibrary(NSURL *store,NSError **err) {
    NSData *original=[NSData dataWithContentsOfURL:store options:0 error:err];
    if(!original)return nil;
    id records=[NSJSONSerialization JSONObjectWithData:original options:0 error:err];
    if(![records isKindOfClass:NSArray.class])return nil;
    NSMutableArray *clean=[NSMutableArray array];
    for(id entry in records)if(!failedImport(entry))[clean addObject:entry];
    if(!validLibrary(clean))return nil;
    if(clean.count!=[records count]) {
        NSString *name=[NSString stringWithFormat:@"library-before-repair-%@.json",NSUUID.UUID.UUIDString];
        NSURL *backup=[root URLByAppendingPathComponent:name];
        NSData *repaired=[NSJSONSerialization dataWithJSONObject:clean options:0 error:err];
        if(!repaired || ![original writeToURL:backup options:NSDataWritingWithoutOverwriting error:err] ||
           ![repaired writeToURL:store options:NSDataWritingAtomic error:err])return nil;
    }
    return clean;
}

@interface Grove:NSObject<NSApplicationDelegate,WKScriptMessageHandlerWithReply,WKURLSchemeHandler,WKNavigationDelegate>
@property AVAudioRecorder *recorder;
@property AVAudioPlayer *player;
@property NSWindow *window;
@property WKWebView *web;
@end
@implementation Grove
-(void)applicationWillTerminate:(NSNotification *)note {
    [self.recorder stop];
    [self.recorder deleteRecording];
}
-(void)historyAction:(NSMenuItem *)item {
    [self.web evaluateJavaScript:item.tag ? @"historyKey(true)" : @"historyKey(false)" completionHandler:nil];
}
-(BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app {return YES;}
-(void)applicationDidFinishLaunching:(NSNotification *)note {
    NSMenu *bar=[NSMenu new];
    NSMenu *app=[NSMenu new],*edit=[[NSMenu alloc] initWithTitle:@"Edit"];
    [bar addItem:[NSMenuItem new]]; bar.itemArray.lastObject.submenu=app;
    [app addItemWithTitle:@"Quit Grove" action:@selector(terminate:) keyEquivalent:@"q"];
    [bar addItem:[NSMenuItem new]]; bar.itemArray.lastObject.submenu=edit;
    for(int i=0;i<2;i++) {
        NSMenuItem *item=[edit addItemWithTitle:i?@"Redo":@"Undo" action:@selector(historyAction:) keyEquivalent:@"z"];
        item.target=self;
        item.tag=i;
        item.keyEquivalentModifierMask=NSEventModifierFlagCommand | (i?NSEventModifierFlagShift:0);
    }
    for(NSString *label in @[@"Cut",@"Copy",@"Paste",@"Select All"]) {
        NSString *key=@{@"Cut":@"x",@"Copy":@"c",@"Paste":@"v",@"Select All":@"a"}[label];
        NSString *action=[label isEqual:@"Select All"]?@"selectAll":label.lowercaseString;
        [edit addItemWithTitle:label action:NSSelectorFromString([action stringByAppendingString:@":"]) keyEquivalent:key];
    }
    NSApp.mainMenu=bar;
    WKWebViewConfiguration *config=[WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"grove"];
    [config setURLSchemeHandler:self forURLScheme:@"grove"];
    self.web=[[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
    self.web.navigationDelegate=self;
    self.window=[[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,1080,720) styleMask:15 backing:NSBackingStoreBuffered defer:NO];
    self.window.releasedWhenClosed=NO;
    self.window.title=@"Grove";
    self.window.minSize=NSMakeSize(800,560);
    self.window.contentView=self.web;
    [self.window center];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    NSURL *path=NSBundle.mainBundle.resourceURL;
    [self.web loadFileURL:[path URLByAppendingPathComponent:@"index.html"] allowingReadAccessToURL:path];
}
-(void)webView:(WKWebView *)web decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    handler(action.request.URL.isFileURL && [action.request.URL.lastPathComponent isEqual:@"index.html"] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
-(void)webView:(WKWebView *)web stopURLSchemeTask:(id<WKURLSchemeTask>)task {}
-(void)webView:(WKWebView *)web startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSURL *u=task.request.URL;
    NSArray *parts=u.pathComponents;
    if(parts.count==4 && [[NSUUID alloc] initWithUUIDString:parts[1]] && numeric(parts[2])) {
        NSURL *file=[[root URLByAppendingPathComponent:parts[1]] URLByAppendingPathComponent:parts[2]];
        NSData *data=[NSData dataWithContentsOfURL:file];
        NSString *mime=[UTType typeWithFilenameExtension:parts[3]].preferredMIMEType;
        if(data && ([mime hasPrefix:@"image/"] || [mime hasPrefix:@"audio/"])) {
            [task didReceiveResponse:[[NSURLResponse alloc] initWithURL:u MIMEType:mime expectedContentLength:data.length textEncodingName:nil]];
            [task didReceiveData:data]; [task didFinish]; return;
        }
    }
    [task didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorFileDoesNotExist userInfo:nil]];
}
-(void)userContentController:(WKUserContentController *)ctl didReceiveScriptMessage:(WKScriptMessage *)msg replyHandler:(void (^)(id,NSString *))reply {
    if(!msg.frameInfo.mainFrame) {reply(nil,@"Invalid frame");return;}
    NSDictionary *body=msg.body;
    NSString *op=body[@"op"];
    NSURL *store=[root URLByAppendingPathComponent:@"library.json"];
    BOOL plans=[op isEqual:@"loadPlans"] || [op isEqual:@"savePlans"];
    if(plans || [op isEqual:@"loadExams"] || [op isEqual:@"saveExams"]) {
        NSURL *path=[root URLByAppendingPathComponent:plans?@"plans.json":@"exams.json"];
        NSError *err=nil;
        if([op isEqual:@"loadExams"] || [op isEqual:@"loadPlans"]) {
            if(![fm fileExistsAtPath:path.path]) {reply(@[],nil);return;}
            NSData *data=[NSData dataWithContentsOfURL:path options:0 error:&err];
            id exams=data?[NSJSONSerialization JSONObjectWithData:data options:0 error:&err]:nil;
            if([exams isKindOfClass:NSArray.class])reply(exams,nil);
            else reply(nil,err.localizedDescription?:@"Cannot read saved planner data.");
        } else {
            if(![body[plans?@"plans":@"exams"] isKindOfClass:NSArray.class]) {reply(nil,@"Invalid planner data.");return;}
            NSData *data=[NSJSONSerialization dataWithJSONObject:body[plans?@"plans":@"exams"] options:0 error:&err];
            if(data && [data writeToURL:path options:NSDataWritingAtomic error:&err])reply(@YES,nil);
            else reply(nil,err.localizedDescription?:@"Could not save planner data.");
        }
        return;
    }
    if([op isEqual:@"zoom"]) {
        int step=[body[@"step"] intValue];
        self.web.pageZoom=step?MAX(.6,MIN(2,self.web.pageZoom+.1*step)):1;
        reply(@YES,nil);return;
    }
    if([op isEqual:@"export"]) {
        NSSavePanel *panel=NSSavePanel.savePanel;
        panel.nameFieldStringValue=@"Grove cards.txt";
        [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result){
            if(result!=NSModalResponseOK){reply(@NO,nil);return;}
            NSError *error=nil;
            BOOL ok=[body[@"text"] writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error];
            reply(@(ok),error.localizedDescription);
        }];
        return;
    }
    if([op isEqual:@"record"]) {
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted){
            dispatch_async(dispatch_get_main_queue(),^{
                if(!granted) {reply(nil,@"Allow microphone access in System Settings to record.");return;}
                [self.player stop];
                [self.recorder stop];
                [self.recorder deleteRecording];
                NSURL *file=[[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingString:@".m4a"]];
                NSDictionary *settings=@{AVFormatIDKey:@(kAudioFormatMPEG4AAC),AVSampleRateKey:@44100,AVNumberOfChannelsKey:@1};
                self.recorder=[[AVAudioRecorder alloc] initWithURL:file settings:settings error:nil];
                if([self.recorder recordForDuration:60]) reply(@YES,nil);
                else reply(nil,@"Could not start recording.");
            });
        }];
        return;
    }
    if([op isEqual:@"stop"]) {
        [self.recorder stop]; [self.player stop]; reply(@YES,nil);return;
    }
    if([op isEqual:@"voice"]) {
        if(!self.recorder) {reply(nil,@"Press Shift+V to record your voice first.");return;}
        self.player=[[AVAudioPlayer alloc] initWithContentsOfURL:self.recorder.url error:nil];
        if([self.player play]) reply(@YES,nil);
        else reply(nil,@"Recording unavailable.");
        return;
    }
    if([op isEqual:@"load"]) {
        if(![fm fileExistsAtPath:store.path]) {reply(@[],nil);return;}
        NSError *err=nil;
        NSArray *items=readLibrary(store,&err);
        reply(items,items?nil:(err.localizedDescription?:@"Unrecognized library format. The original file was left intact."));return;
    }
    if([op isEqual:@"save"]) {
        if(!validLibrary(body[@"decks"])) {reply(nil,@"Invalid deck data. Your saved library was left intact.");return;}
        NSError *err=nil;
        NSData *data=[NSJSONSerialization dataWithJSONObject:body[@"decks"] options:0 error:&err];
        if(data && [body[@"backup"] boolValue]) {
            NSString *name=[NSString stringWithFormat:@"library-before-split-%@.json",NSUUID.UUID.UUIDString];
            if(![fm copyItemAtURL:store toURL:[root URLByAppendingPathComponent:name] error:&err]) {
                reply(nil,err.localizedDescription?:@"Cannot back up the library.");return;
            }
        }
        if([data writeToURL:store options:NSDataWritingAtomic error:&err]) reply(@YES,nil);
        else reply(nil,err.localizedDescription ?: @"Could not save your library.");
        return;
    }
    if([op isEqual:@"remove"] && [[NSUUID alloc] initWithUUIDString:body[@"id"]]) {
        [fm removeItemAtURL:[root URLByAppendingPathComponent:body[@"id"]] error:nil];
        reply(@YES,nil);return;
    }
    if(![op isEqual:@"import"]) {reply(nil,@"Unknown command");return;}
    NSOpenPanel *panel=NSOpenPanel.openPanel;
    panel.allowedContentTypes=@[[UTType typeWithFilenameExtension:@"apkg"]];
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result){
        if(result!=NSModalResponseOK) {reply(@NO,nil);return;}
        [self importFile:panel.URL reply:reply];
    }];
}
-(void)importFile:(NSURL *)file reply:(void (^)(id,NSString *))reply {
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
            NSURL *dir=[root URLByAppendingPathComponent:NSUUID.UUID.UUIDString];
            [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
            NSDictionary *package=nil;
            @try {package=readPackage(file,dir);} @catch(NSException *exception) {}
            NSString *failure=package?package[@"error"]:@"The Anki database is empty or unreadable. Check the original .apkg export.";
            if(failure)[fm removeItemAtURL:dir error:nil];
            dispatch_async(dispatch_get_main_queue(),^{reply(failure?nil:package,failure);});
        });
}
@end
int main(int argc,char **argv) {
    @autoreleasepool {
        fm=NSFileManager.defaultManager;
        root=[[[fm URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask] firstObject] URLByAppendingPathComponent:@"Grove"];
        if(argc==3 && !strcmp(argv[1],"--test")) {
            NSURL *dir=[[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:NSUUID.UUID.UUIDString];
            [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
            NSDictionary *p=readPackage([NSURL fileURLWithPath:@(argv[2])],dir);
            if(p[@"error"])fprintf(stderr,"%s\n",[p[@"error"] UTF8String]);
            printf("%lu sections, ",(unsigned long)[[NSSet setWithArray:[p[@"cards"] valueForKey:@"section"]] count]);
            printf("%lu cards, %lu media\n",(unsigned long)[p[@"cards"] count],(unsigned long)[p[@"media"] count]);
            [fm removeItemAtURL:dir error:nil];
            return ![p[@"cards"] count];
        }
        [fm createDirectoryAtURL:root withIntermediateDirectories:YES attributes:nil error:nil];
        Grove *delegate=[Grove new];
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        NSApp.delegate=delegate;
        [NSApp run];
    }
    return 0;
}
