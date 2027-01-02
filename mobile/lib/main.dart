import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';

const gold = Color(0xffe6c578),
    mint = Color(0xffe6c578),
    bg = Color(0xff090a0a),
    panel = Color(0xff181b1a),
    muted = Color(0xffa1a7a4);
final api = Api();
final routeObserver = RouteObserver<PageRoute<dynamic>>();
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: bg,
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );
  runApp(const Almukhbity());
  api.init();
}

String txt(String sw, String en) => api.t(sw, en);
String str(dynamic value) => value?.toString() ?? '';
bool yes(dynamic v) => v == true || v == 1;
void toast(BuildContext c, Object e) {
  if (c.mounted)
    ScaffoldMessenger.of(c).showSnackBar(
      SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
    );
}

Future<void> protect(BuildContext c, Future<void> Function() f) async {
  try {
    await f();
  } catch (e) {
    if (c.mounted) toast(c, e);
  }
}

Future<bool> mustLogin(BuildContext c) async {
  if (api.signedIn) return true;
  await Navigator.of(c)
      .push(MaterialPageRoute(builder: (_) => const LoginPage()));
  return api.signedIn;
}

String count(dynamic v) {
  final n = int.tryParse(str(v)) ?? 0;
  return n >= 1000000
      ? '${(n / 1000000).toStringAsFixed(1)}M'
      : n >= 1000
      ? '${(n / 1000).toStringAsFixed(1)}K'
      : '$n';
}

Widget personAvatar(Data? data, double radius) {
  final name = str(data?['name']), path = str(data?['avatar']);
  final allowed = RegExp(r'^/api/avatars/[a-zA-Z0-9_-]+(?:\?v=\d+)?$')
      .hasMatch(path);
  return CircleAvatar(
    radius: radius,
    backgroundColor: panel,
    foregroundImage: allowed
        ? NetworkImage(api.uri(path).toString(), headers: api.headers)
        : null,
    onForegroundImageError: allowed ? (_, __) {} : null,
    child: Text(
      name.isEmpty ? '?' : name[0].toUpperCase(),
      style: TextStyle(
        color: mint,
        fontWeight: FontWeight.w800,
        fontSize: radius * .9,
      ),
    ),
  );
}

Widget brandLockup({double width = 208}) => Image.asset(
  'assets/logo.png',
  width: width,
  semanticLabel: 'ALMUKHBITY TV',
);

class Almukhbity extends StatelessWidget {
  const Almukhbity({super.key});
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: api,
    builder: (c, _) => MaterialApp(
      debugShowCheckedModeBanner: false,
      navigatorObservers: [routeObserver],
      title: 'Almukhbity TV',
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: bg,
        colorScheme: ColorScheme.fromSeed(
          seedColor: mint,
          brightness: Brightness.dark,
          surface: panel,
        ),
        useMaterial3: true,
        inputDecorationTheme: const InputDecorationTheme(
          border: OutlineInputBorder(),
          filled: true,
        ),
        snackBarTheme: const SnackBarThemeData(
          backgroundColor: panel,
          contentTextStyle: TextStyle(color: Colors.white),
        ),
      ),
      home: !api.ready
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : api.base.isEmpty
          ? const ServerPage()
          : const HomeShell(),
    ),
  );
}

class ServerPage extends StatefulWidget {
  const ServerPage({super.key});
  @override
  State<ServerPage> createState() => _ServerPageState();
}

class _ServerPageState extends State<ServerPage> {
  final url = TextEditingController(text: api.base);
  bool busy = false;
  @override
  void dispose() {
    url.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext c) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(28),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(child: brandLockup(width: 245)),
                const SizedBox(height: 22),
                const Text(
                  'Almukhbity TV',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 34,
                    fontWeight: FontWeight.w800,
                    color: gold,
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  txt(
                    'Unganisha server rasmi ya Almukhbity TV.',
                    'Connect to the official Almukhbity TV server.',
                  ),
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: muted),
                ),
                const SizedBox(height: 24),
                TextField(
                  controller: url,
                  keyboardType: TextInputType.url,
                  decoration: const InputDecoration(
                    labelText: 'HTTPS server URL',
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: busy
                      ? null
                      : () async {
                          setState(() => busy = true);
                          await protect(c, () async {
                            await api.setBase(url.text);
                            if (c.mounted)
                              Navigator.of(c)
                                  .popUntil((route) => route.isFirst);
                          });
                          if (mounted) setState(() => busy = false);
                        },
                  child: Text(
                    busy
                        ? txt('Inaunganisha…', 'Connecting…')
                        : txt('Unganisha', 'Connect'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final name = TextEditingController(),
      user = TextEditingController(),
      email = TextEditingController(),
      pass = TextEditingController();
  bool signup = false, busy = false, agree = false;
  @override
  void dispose() {
    for (final t in [name, user, email, pass]) {
      t.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext c) => Scaffold(
    appBar: AppBar(title: Text(txt('Akaunti yako', 'Your account'))),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Center(child: brandLockup(width: 250)),
        const SizedBox(height: 20),
        if (signup) ...[
          TextField(
            controller: name,
            decoration: InputDecoration(labelText: txt('Jina', 'Name')),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: user,
            decoration: const InputDecoration(labelText: 'Username'),
          ),
          const SizedBox(height: 12),
        ],
        TextField(
          controller: email,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(labelText: 'Email'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: pass,
          obscureText: true,
          decoration: InputDecoration(labelText: txt('Nenosiri', 'Password')),
        ),
        if (signup)
          CheckboxListTile(
            value: agree,
            onChanged: (v) => setState(() => agree = v ?? false),
            title: Text(
              txt(
                'Ninakubali kutumia app kwa maudhui ya Kiislamu yenye heshima.',
                'I agree to share respectful Islamic content.',
              ),
            ),
          ),
        const SizedBox(height: 18),
        FilledButton(
          onPressed: busy || (signup && !agree)
              ? null
              : () async {
                  setState(() => busy = true);
                  await protect(c, () async {
                    await api.signIn({
                      'email': email.text,
                      'password': pass.text,
                      if (signup) 'name': name.text,
                      if (signup) 'username': user.text,
                    }, signup);
                    if (c.mounted) Navigator.pop(c);
                  });
                  if (mounted) setState(() => busy = false);
                },
          child: Text(
            busy
                ? txt('Subiri…', 'Please wait…')
                : signup
                ? txt('Jisajili', 'Sign up')
                : txt('Ingia', 'Sign in'),
          ),
        ),
        TextButton(
          onPressed: () => setState(() => signup = !signup),
          child: Text(
            signup
                ? txt('Nina akaunti', 'I have an account')
                : txt('Fungua akaunti', 'Create an account'),
          ),
        ),
      ],
    ),
  );
}

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int index = 0, revision = 0;
  bool publishing = false;
  Future<void> select(int value) async {
    if (publishing && value != index) {
      toast(
        context,
        txt('Subiri uchapishaji ukamilike.', 'Wait for publishing to finish.'),
      );
      return;
    }
    if (value == 2 && !await mustLogin(context)) return;
    if (mounted) setState(() => index = value);
  }

  void explore() => Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => const Scaffold(body: SafeArea(child: SearchPage())),
    ),
  );
  @override
  Widget build(BuildContext c) {
    final pages = [
      FeedPage(
        key: ValueKey('feed$revision'),
        onCreate: () => select(2),
        onExplore: explore,
      ),
      FeedPage(
        key: ValueKey('friends$revision'),
        initialMode: 'friends',
        onCreate: () => select(2),
        onExplore: explore,
      ),
      UploadPage(
        onBusy: (value) {
          if (mounted) setState(() => publishing = value);
        },
        onDone: () {
          setState(() {
            publishing = false;
            index = 0;
            revision++;
          });
        },
      ),
      const InboxPage(),
      const ProfilePage(),
    ];
    return Scaffold(
      body: SafeArea(bottom: false, child: pages[index]),
      bottomNavigationBar: AlmNavigation(selected: index, onSelect: select),
    );
  }
}

class AlmNavigation extends StatelessWidget {
  final int selected;
  final ValueChanged<int> onSelect;
  const AlmNavigation({
    required this.selected,
    required this.onSelect,
    super.key,
  });
  @override
  Widget build(BuildContext c) {
    final icons = [
      selected == 0 ? Icons.home_rounded : Icons.home_outlined,
      selected == 1 ? Icons.people_alt_rounded : Icons.people_outline_rounded,
      Icons.add_rounded,
      selected == 3 ? Icons.forum_rounded : Icons.forum_outlined,
      selected == 4 ? Icons.person_rounded : Icons.person_outline_rounded,
    ];
    final labels = [
      txt('Nyumbani', 'Home'),
      txt('Marafiki', 'Friends'),
      txt('Unda', 'Create'),
      txt('Ujumbe', 'Inbox'),
      txt('Wasifu', 'Profile'),
    ];
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: bg,
        border: Border(top: BorderSide(color: Color(0xff242923))),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 62,
          child: Row(
            children: [
              for (int i = 0; i < 5; i++)
                Expanded(
                  child: Semantics(
                    selected: selected == i,
                    button: true,
                    child: InkWell(
                      onTap: () => onSelect(i),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          if (i == 2)
                            Container(
                              width: 48,
                              height: 36,
                              decoration: BoxDecoration(
                                color: mint,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Icon(icons[i], size: 29, color: bg),
                            )
                          else
                            Icon(
                              icons[i],
                              color: selected == i
                                  ? Colors.white
                                  : Colors.white60,
                              size: 27,
                            ),
                          const SizedBox(height: 5),
                          Text(
                            labels[i],
                            maxLines: 1,
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: selected == i
                                  ? FontWeight.w800
                                  : FontWeight.w500,
                              color: selected == i ? mint : Colors.white70,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class Empty extends StatelessWidget {
  final String title, description;
  final VoidCallback? retry;
  const Empty(this.title, this.description, {this.retry, super.key});
  @override
  Widget build(BuildContext c) => Center(
    child: Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.play_circle_outline, size: 67, color: mint),
          const SizedBox(height: 22),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          Text(
            description,
            textAlign: TextAlign.center,
            style: const TextStyle(color: muted),
          ),
          if (retry != null) ...[
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: retry,
              child: Text(txt('Jaribu tena', 'Retry')),
            ),
          ],
        ],
      ),
    ),
  );
}

class FeedPage extends StatefulWidget {
  final VoidCallback onCreate, onExplore;
  final String initialMode;
  const FeedPage({
    required this.onCreate,
    required this.onExplore,
    this.initialMode = 'for_you',
    super.key,
  });
  @override
  State<FeedPage> createState() => _FeedPageState();
}

class _FeedPageState extends State<FeedPage> {
  List<Data> items = [];
  String mode = 'for_you', error = '';
  bool loading = true, more = false;
  int? next;
  int active = 0, generation = 0;
  final controller = PageController();
  @override
  void initState() {
    super.initState();
    mode = widget.initialMode;
    load();
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  Future<void> load({bool append = false}) async {
    if (append && (more || next == null)) return;
    final g = append ? generation : ++generation;
    if (mounted) setState(() => append ? more = true : loading = true);
    try {
      final data = await api.request(
        '/feed?mode=$mode&offset=${append ? next : 0}',
      );
      if (!mounted || g != generation) return;
      setState(() {
        items = append
            ? [...items, ...rows(data['items'])]
            : rows(data['items']);
        next = data['next'] as int?;
        error = '';
        if (!append) active = 0;
      });
      if (!append && controller.hasClients) controller.jumpToPage(0);
    } catch (e) {
      if (mounted && g == generation) setState(() => error = str(e));
    } finally {
      if (mounted && g == generation)
        setState(() {
          loading = false;
          more = false;
        });
    }
  }

  @override
  Widget build(BuildContext c) => Stack(
    fit: StackFit.expand,
    children: [
      const ColoredBox(color: Color(0xff060a08)),
      if (loading)
        const Center(child: CircularProgressIndicator(color: mint))
      else if (error.isNotEmpty)
        Empty(
          txt('Tatizo la muunganisho', 'Connection problem'),
          error,
          retry: load,
        )
      else if (items.isEmpty)
        FeedWelcome(
          following: mode == 'following' || mode == 'friends',
          onCreate: widget.onCreate,
          onExplore: widget.onExplore,
          onRefresh: load,
        )
      else
        PageView.builder(
          controller: controller,
          scrollDirection: Axis.vertical,
          itemCount: items.length,
          onPageChanged: (i) {
            setState(() => active = i);
            if (i >= items.length - 3) load(append: true);
          },
          itemBuilder: (c, i) => VideoPanel(
            key: ValueKey(items[i]['id']),
            video: items[i],
            active: i == active,
            topInset: 91,
            onDismiss: () {
              load();
            },
          ),
        ),
      Positioned(
        top: 0,
        left: 0,
        right: 0,
        child: Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                Color(0xd8000000),
                Color(0x55000000),
                Colors.transparent,
              ],
            ),
          ),
          padding: const EdgeInsets.fromLTRB(16, 4, 9, 0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: brandLockup(width: 170),
                    ),
                  ),
                  IconButton(
                    tooltip: txt('Tafuta', 'Search'),
                    onPressed: widget.onExplore,
                    icon: const Icon(
                      Icons.search_rounded,
                      color: Colors.white,
                      size: 27,
                    ),
                  ),
                ],
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.start,
                children: [
                  for (final tab in [
                    {'id': 'for_you', 'label': txt('Kwako', 'For you')},
                    {'id': 'following', 'label': txt('Nafuata', 'Following')},
                    {'id': 'trending', 'label': txt('Maarufu', 'Trending')},
                    if (widget.initialMode == 'friends')
                      {'id': 'friends', 'label': txt('Marafiki', 'Friends')},
                  ])
                    Flexible(
                      child: Semantics(
                        selected: mode == tab['id'],
                        button: true,
                        child: InkWell(
                          onTap: () {
                            if (mode != tab['id']) {
                              setState(() => mode = tab['id']!);
                              load();
                            }
                          },
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(9, 7, 9, 9),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  tab['label']!,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: mode == tab['id']
                                        ? FontWeight.w800
                                        : FontWeight.w500,
                                    color: mode == tab['id']
                                        ? Colors.white
                                        : Colors.white70,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                AnimatedContainer(
                                  duration: const Duration(milliseconds: 160),
                                  height: 2.5,
                                  width: mode == tab['id'] ? 24 : 0,
                                  decoration: BoxDecoration(
                                    color: gold,
                                    borderRadius: BorderRadius.circular(3),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    ],
  );
}

class FeedWelcome extends StatelessWidget {
  final bool following;
  final VoidCallback onCreate, onExplore, onRefresh;
  const FeedWelcome({
    required this.following,
    required this.onCreate,
    required this.onExplore,
    required this.onRefresh,
    super.key,
  });
  @override
  Widget build(BuildContext c) => Stack(
    fit: StackFit.expand,
    children: [
      const ColoredBox(color: Colors.black),
      Center(
        child: Transform.translate(
          offset: const Offset(0, -60),
          child: Icon(
            Icons.play_circle_outline_rounded,
            size: 88,
            color: Colors.white24,
          ),
        ),
      ),
      Align(
        alignment: Alignment.bottomLeft,
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 76, 24, 32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  following
                      ? txt('Marafiki wako', 'Your community')
                      : 'ALMUKHBITY TV',
                  style: const TextStyle(
                    color: mint,
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  following
                      ? txt('Fuata creators.', 'Follow creators.')
                      : txt('Video za Kiislamu.', 'Islamic videos.'),
                  style: const TextStyle(
                    fontSize: 29,
                    height: 1.12,
                    letterSpacing: -.75,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  following
                      ? txt(
                          'Video za unaowafuata zitaonekana hapa.',
                          'Videos from creators you follow appear here.',
                        )
                      : txt(
                          'Hakuna video bado. Chapisha video ya kwanza au gundua mada.',
                          'No videos yet. Publish the first video or explore topics.',
                        ),
                  style: const TextStyle(
                    fontSize: 15,
                    color: Colors.white70,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 23),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: following ? onExplore : onCreate,
                        style: FilledButton.styleFrom(
                          backgroundColor: mint,
                          foregroundColor: bg,
                          minimumSize: const Size(0, 49),
                        ),
                        icon: Icon(following ? Icons.search : Icons.add),
                        label: Text(
                          following
                              ? txt('Gundua', 'Explore')
                              : txt('Chapisha video', 'Publish video'),
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    IconButton.outlined(
                      onPressed: onRefresh,
                      tooltip: txt('Sasisha', 'Refresh'),
                      icon: const Icon(Icons.refresh_rounded),
                    ),
                  ],
                ),
                if (!following)
                  TextButton(
                    onPressed: onExplore,
                    child: Text(
                      txt('Gundua mada', 'Explore topics'),
                      style: const TextStyle(color: Colors.white70),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    ],
  );
}

class VideoPanel extends StatefulWidget {
  final Data video;
  final bool active;
  final VoidCallback? onDismiss;
  final double topInset;
  const VideoPanel({
    required this.video,
    required this.active,
    this.onDismiss,
    this.topInset = 0,
    super.key,
  });
  @override
  State<VideoPanel> createState() => _VideoPanelState();
}

class _VideoPanelState extends State<VideoPanel>
    with WidgetsBindingObserver, RouteAware {
  PageRoute<dynamic>? subscribedRoute;
  bool resumeOnReturn = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final route = ModalRoute.of(context);
    if (route is PageRoute<dynamic> && route != subscribedRoute) {
      routeObserver.unsubscribe(this);
      subscribedRoute = route;
      routeObserver.subscribe(this, route);
    }
  }

  @override
  void didPushNext() {
    resumeOnReturn = player?.value.isPlaying ?? false;
    player?.pause();
  }

  @override
  void didPopNext() {
    if (widget.active && resumeOnReturn) player?.play();
    resumeOnReturn = false;
  }

  VideoPlayerController? player;
  bool mute = false, busy = false, viewed = false, heartBurst = false;
  String error = '';
  int gen = 0;
  int lastReport = 0, watchedMs=0, lastWatchMs=0, lastPositionMs=0;
  final watchClock=Stopwatch()..start();
  Data get v => widget.video;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.active) start();
  }

  @override
  void didUpdateWidget(covariant VideoPanel old) {
    super.didUpdateWidget(old);
    if (widget.active && !old.active) {
      start();
    } else if (!widget.active && old.active) {
      stop();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) {
      player?.pause();
    } else if (widget.active) {
      player?.play();
    }
  }

  Future<void> start() async {
    if (player != null) {
      await player!.play();
      return;
    }
    final g = ++gen;
    try {
      if (mounted) setState(() => error = '');
      final info = v['provider'] == 'r2'
          ? <String, dynamic>{'provider': 'r2', 'url': '/api/media/${v['id']}'}
          : await api.request('/videos/${v['id']}/play');
      final stream = info['provider'] == 'stream';
      final u = api.uri(str(stream ? info['hls'] : info['url']));
      final p = VideoPlayerController.networkUrl(
        u,
        httpHeaders: stream ? {} : api.headers,
      );
      await p.initialize();
      if (p.value.size.width <= 0 || p.value.size.height <= 0) {
        await p.dispose();
        throw Exception(
          txt(
            'Video hii haina picha inayoweza kuchezwa.',
            'This video has no playable image.',
          ),
        );
      }
      if (!mounted || g != gen || !widget.active) {
        await p.dispose();
        return;
      }
      player = p;
      await p.setLooping(true);
      await p.setVolume(mute ? 0 : 1);
      p.addListener(watch);
      await p.play();
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted && g == gen) setState(() => error = str(e));
    }
  }

  void watch() {
    final p = player;
    if (p == null || !p.value.isInitialized) return;
    final tick=watchClock.elapsedMilliseconds, position=p.value.position.inMilliseconds;
    if(!widget.active || !p.value.isPlaying || p.value.isBuffering){lastWatchMs=0;return;}
    final interval=tick-lastWatchMs, delta=position-lastPositionMs;
    if(lastWatchMs>0 && interval<=1500 && delta>=0 && delta<=interval*2+500)watchedMs+=interval;
    lastWatchMs=tick;lastPositionMs=position;
    final sec=(watchedMs~/1000).clamp(0,7200).toInt();
    if (sec >= 3 && (lastReport == 0 || sec - lastReport >= 15)) {
      lastReport = sec;
      viewed = true;
      api
          .request(
            '/videos/${v['id']}/view',
            method: 'POST',
            body: {'seconds': sec},
          )
          .catchError((_) => <String, dynamic>{});
    }
  }

  void stop() {
    gen++;lastWatchMs=0;
    final p = player;
    player = null;
    if (p != null) {
      p.removeListener(watch);
      p.dispose();
    }
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    routeObserver.unsubscribe(this);
    WidgetsBinding.instance.removeObserver(this);
    gen++;
    player?.removeListener(watch);
    player?.dispose();
    super.dispose();
  }

  Future<void> react(String action, String key) async {
    if (busy || !await mustLogin(context) || !mounted) return;
    setState(() => busy = true);
    await protect(context, () async {
      final current = yes(v[key]);
      final data = await api.request(
        '/videos/${v['id']}/$action',
        method: current ? 'DELETE' : 'PUT',
      );
      if (mounted)
        setState(() {
          v[key] = !current;
          if (action == 'like') v['likes'] = data['count'];
        });
    });
    if (mounted) setState(() => busy = false);
  }

  Widget rail(
    IconData icon,
    String label,
    VoidCallback handler, {
    bool selected = false,
    Color activeColor = mint,
  }) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 1),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: label,
          onPressed: handler,
          icon: Icon(
            icon,
            size: 31,
            color: selected ? activeColor : Colors.white,
            shadows: const [Shadow(color: Colors.black, blurRadius: 6)],
          ),
          style: IconButton.styleFrom(
            minimumSize: const Size(44, 44),
            padding: EdgeInsets.zero,
          ),
        ),
        Text(
          label,
          style: const TextStyle(
            fontSize: 10,
            color: Colors.white,
            shadows: [Shadow(color: Colors.black, blurRadius: 4)],
          ),
        ),
      ],
    ),
  );
  Future<void> showCreator(BuildContext c) async {
    final wasPlaying = player?.value.isPlaying ?? false;
    await player?.pause();
    if (!c.mounted) return;
    await Navigator.push(
      c,
      MaterialPageRoute(
        builder: (_) => PublicProfile(id: str(v['creator_id'])),
      ),
    );
    if (mounted && widget.active && wasPlaying) await player?.play();
  }

  Future<void> followCreator(BuildContext c) async {
    if (!await mustLogin(c) || !c.mounted) return;
    await protect(c, () async {
      await api.request(
        '/users/${v['creator_id']}/follow',
        method: yes(v['following']) ? 'DELETE' : 'PUT',
      );
      if (mounted) setState(() => v['following'] = !yes(v['following']));
    });
  }

  Future<void> doubleLike() async {
    HapticFeedback.selectionClick();
    if (mounted) setState(() => heartBurst = true);
    Future<void>.delayed(const Duration(milliseconds: 650), () {
      if (mounted) setState(() => heartBurst = false);
    });
    if (!yes(v['liked'])) await react('like', 'liked');
  }

  void togglePlay() {
    final p = player;
    if (p == null) return;
    if (p.value.isPlaying) {
      p.pause();
    } else {
      p.play();
    }
    if (mounted) setState(() {});
  }

  void videoOptions(BuildContext c) {
    showModalBottomSheet(
      context: c,
      builder: (sheet) => SafeArea(
        child: Wrap(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(
                txt('Kasi ya video', 'Playback speed'),
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                for (final speed in [.75, 1.0, 1.5, 2.0])
                  TextButton(
                    onPressed: () {
                      player?.setPlaybackSpeed(speed);
                      Navigator.pop(sheet);
                    },
                    child: Text('${speed}×'),
                  ),
              ],
            ),
            ListTile(
              leading: const Icon(Icons.flag_outlined),
              title: Text(txt('Ripoti video', 'Report video')),
              onTap: () {
                Navigator.pop(sheet);
                report(c, 'video', str(v['id']));
              },
            ),
            ListTile(
              leading: const Icon(Icons.not_interested),
              title: Text(txt('Sipendezwi', 'Not interested')),
              onTap: () async {
                Navigator.pop(sheet);
                if (await mustLogin(c))
                  await protect(c, () async {
                    await api.request(
                      '/videos/${v['id']}/not-interested',
                      method: 'PUT',
                    );
                    widget.onDismiss?.call();
                  });
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext c) {
    final p = player;
    final initialized = p?.value.isInitialized == true;
    return Stack(
      fit: StackFit.expand,
      children: [
        const ColoredBox(color: Colors.black),
        if (initialized && p != null)
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: togglePlay,
            onDoubleTap: doubleLike,
            onLongPress: () => videoOptions(c),
            onHorizontalDragEnd: (d) {
              if ((d.primaryVelocity ?? 0) < -250) showCreator(c);
            },
            child: ClipRect(
              child: SizedBox.expand(
                child: FittedBox(
                  fit: p!.value.aspectRatio < .9
                      ? BoxFit.cover
                      : BoxFit.contain,
                  child: SizedBox(
                    width: p.value.size.width,
                    height: p.value.size.height,
                    child: VideoPlayer(p),
                  ),
                ),
              ),
            ),
          )
        else if (error.isNotEmpty)
          Empty(
            txt('Video haipatikani', 'Video unavailable'),
            error,
            retry: start,
          )
        else
          const Center(child: CircularProgressIndicator(color: mint)),
        const IgnorePointer(
          child: Align(
            alignment: Alignment.bottomCenter,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Colors.transparent, Color(0xd9000000)],
                ),
              ),
              child: SizedBox(height: 240, width: double.infinity),
            ),
          ),
        ),
        if (initialized && p != null)
          ValueListenableBuilder<VideoPlayerValue>(
            valueListenable: p!,
            builder: (c, value, _) => IgnorePointer(
              child: Center(
                child: AnimatedOpacity(
                  duration: const Duration(milliseconds: 150),
                  opacity: value.isPlaying ? 0 : 1,
                  child: const Icon(
                    Icons.play_arrow_rounded,
                    color: Colors.white70,
                    size: 78,
                  ),
                ),
              ),
            ),
          ),
        if (heartBurst)
          const IgnorePointer(
            child: Center(
              child: Icon(
                Icons.favorite_rounded,
                size: 94,
                color: Color(0xfff36c76),
                shadows: [Shadow(color: Colors.black, blurRadius: 14)],
              ),
            ),
          ),
        Positioned(
          top: 8 + widget.topInset,
          right: 12,
          child: IconButton(
            tooltip: txt('Sauti', 'Sound'),
            onPressed: () {
              setState(() => mute = !mute);
              p?.setVolume(mute ? 0 : 1);
            },
            icon: Icon(
              mute ? Icons.volume_off_rounded : Icons.volume_up_rounded,
              color: Colors.white,
              shadows: const [Shadow(color: Colors.black, blurRadius: 6)],
            ),
          ),
        ),
        Positioned(
          right: 7,
          bottom: 24,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: 58,
                height: 72,
                child: Stack(
                  alignment: Alignment.topCenter,
                  children: [
                    GestureDetector(
                      onTap: () => showCreator(c),
                      child: CircleAvatar(
                        radius: 23,
                        backgroundColor: Colors.white,
                        child: personAvatar(v, 21),
                      ),
                    ),
                    if (api.user?['id'] != v['creator_id'])
                      Positioned(
                        bottom: 7,
                        child: Semantics(
                          button: true,
                          label: txt('Fuata', 'Follow'),
                          child: GestureDetector(
                            onTap: () => followCreator(c),
                            child: Container(
                              width: 26,
                              height: 26,
                              decoration: BoxDecoration(
                                color: yes(v['following']) ? panel : mint,
                                shape: BoxShape.circle,
                                border: Border.all(
                                  color: Colors.white,
                                  width: 1.5,
                                ),
                              ),
                              child: Icon(
                                yes(v['following'])
                                    ? Icons.check_rounded
                                    : Icons.add_rounded,
                                size: 18,
                                color: yes(v['following']) ? mint : bg,
                              ),
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              rail(
                yes(v['liked'])
                    ? Icons.favorite_rounded
                    : Icons.favorite_border_rounded,
                count(v['likes']),
                () => react('like', 'liked'),
                selected: yes(v['liked']),
                activeColor: const Color(0xfff36c76),
              ),
              rail(
                Icons.chat_bubble_outline_rounded,
                count(v['comments']),
                () => showComments(c, v),
              ),
              rail(
                yes(v['saved'])
                    ? Icons.bookmark_rounded
                    : Icons.bookmark_border_rounded,
                txt('Hifadhi', 'Save'),
                () => react('save', 'saved'),
                selected: yes(v['saved']),
                activeColor: gold,
              ),
              rail(
                Icons.send_rounded,
                txt('Shiriki', 'Share'),
                () => Share.share('${api.base}/watch/${v['id']}'),
              ),
              rail(
                Icons.more_horiz_rounded,
                txt('Zaidi', 'More'),
                () => videoOptions(c),
              ),
            ],
          ),
        ),
        Positioned(
          left: 15,
          right: 75,
          bottom: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (str(v['category_sw']).isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: const Color(0xa5203629),
                    borderRadius: BorderRadius.circular(5),
                  ),
                  child: Text(
                    str(
                      api.language == 'sw'
                          ? v['category_sw']
                          : v['category_en'],
                    ),
                    style: const TextStyle(
                      color: mint,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              const SizedBox(height: 6),
              GestureDetector(
                onTap: () => showCreator(c),
                child: Row(
                  children: [
                    Flexible(
                      child: Text(
                        '@${v['username']}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          shadows: [Shadow(color: Colors.black, blurRadius: 5)],
                        ),
                      ),
                    ),
                    if (yes(v['verified']))
                      const Icon(Icons.verified, color: mint, size: 17),
                  ],
                ),
              ),
              const SizedBox(height: 7),
              if (!['Video mpya', 'New video'].contains(str(v['title'])))
                Text(
                  str(v['title']),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              if (str(v['description']).isNotEmpty)
                Text(
                  str(v['description']),
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 14,
                    height: 1.35,
                  ),
                ),
              if (str(v['tags']).isNotEmpty)
                Text(
                  str(v['tags']),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: mint,
                    fontWeight: FontWeight.w600,
                  ),
                ),
            ],
          ),
        ),
        if (initialized && p != null)
          Positioned(
            bottom: 0,
            left: 0,
            right: 0,
            child: VideoProgressIndicator(
              p!,
              allowScrubbing: true,
              padding: const EdgeInsets.symmetric(vertical: 7),
              colors: const VideoProgressColors(
                playedColor: mint,
                bufferedColor: Colors.white38,
                backgroundColor: Colors.white24,
              ),
            ),
          ),
      ],
    );
  }
}

Future<void> report(BuildContext c, String kind, String id) async {
  if (!await mustLogin(c) || !c.mounted) return;
  final text = TextEditingController();
  final result = await showDialog<String>(
    context: c,
    builder: (x) => AlertDialog(
      title: Text(txt('Ripoti', 'Report')),
      content: TextField(
        controller: text,
        maxLines: 3,
        decoration: InputDecoration(labelText: txt('Sababu', 'Reason')),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(x),
          child: Text(txt('Ghairi', 'Cancel')),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(x, text.text),
          child: Text(txt('Tuma', 'Send')),
        ),
      ],
    ),
  );
  text.dispose();
  if (result != null && result.trim().isNotEmpty && c.mounted)
    await protect(c, () async {
      await api.request(
        kind == 'message' ? '/messages/report' : '/reports',
        method: 'POST',
        body: kind == 'message'
            ? {'id': id, 'reason': result}
            : {
                'type': kind,
                'target': id,
                'reason': 'other',
                'details': result,
              },
      );
      if (c.mounted) toast(c, txt('Ripoti imetumwa', 'Report submitted'));
    });
}

Future<void> showComments(BuildContext c, Data video) async {
  await showModalBottomSheet(
    context: c,
    isScrollControlled: true,
    builder: (_) => CommentsSheet(video: video),
  );
}

class CommentsSheet extends StatefulWidget {
  final Data video;
  const CommentsSheet({required this.video, super.key});
  @override
  State<CommentsSheet> createState() => _CommentsState();
}

class _CommentsState extends State<CommentsSheet> {
  final ctl = TextEditingController();
  List<Data> items = [];
  bool loading = true;
  String? reply;
  String get url => '/videos/${widget.video['id']}/comments';
  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    ctl.dispose();
    super.dispose();
  }

  Future<void> load() async {
    await protect(context, () async {
      final d = await api.request(url);
      if (mounted) setState(() => items = rows(d['items']));
    });
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext c) => Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(c).bottom),
    child: SizedBox(
      height: MediaQuery.sizeOf(c).height * .68,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(15),
            child: Text(
              txt('Maoni', 'Comments'),
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
          ),
          Expanded(
            child: loading
                ? const Center(child: CircularProgressIndicator())
                : ListView.builder(
                    itemCount: items.length,
                    itemBuilder: (c, i) {
                      final m = items[i];
                      return ListTile(
                        title: Text(
                          '@${m['username']}',
                          style: const TextStyle(color: mint),
                        ),
                        subtitle: Text(str(m['body'])),
                        trailing: PopupMenuButton<String>(
                          onSelected: (a) {
                            if (a == 'reply')
                              setState(() => reply = str(m['id']));
                            else
                              report(c, 'comment', str(m['id']));
                          },
                          itemBuilder: (_) => [
                            PopupMenuItem(
                              value: 'reply',
                              child: Text(txt('Jibu', 'Reply')),
                            ),
                            PopupMenuItem(
                              value: 'report',
                              child: Text(txt('Ripoti', 'Report')),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
          ),
          if (reply != null)
            TextButton(
              onPressed: () => setState(() => reply = null),
              child: Text(txt('Unajibu maoni · Ghairi', 'Replying · Cancel')),
            ),
          if (yes(widget.video['allow_comments']))
            Padding(
              padding: const EdgeInsets.all(10),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: ctl,
                      decoration: InputDecoration(
                        hintText: txt('Andika maoni…', 'Write a comment…'),
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () async {
                      if (ctl.text.trim().isEmpty || !await mustLogin(c))
                        return;
                      await protect(c, () async {
                        await api.request(
                          url,
                          method: 'POST',
                          body: {
                            'body': ctl.text,
                            if (reply != null) 'parent': reply,
                          },
                        );
                        ctl.clear();
                        reply = null;
                        await load();
                      });
                    },
                    icon: const Icon(Icons.send, color: mint),
                  ),
                ],
              ),
            ),
        ],
      ),
    ),
  );
}

class SearchPage extends StatefulWidget {
  const SearchPage({super.key});
  @override
  State<SearchPage> createState() => _SearchState();
}

class _SearchState extends State<SearchPage> {
  final search = TextEditingController();
  List<Data> cats = [], videos = [], people = [];
  String category = '';
  bool loading = true;
  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    if (mounted) setState(() => loading = true);
    await protect(context, () async {
      final q = Uri.encodeQueryComponent(search.text);
      final data = await Future.wait([
        api.request('/categories'),
        api.request('/feed?mode=latest&q=$q&category=$category'),
        api.request('/search/users?q=$q'),
      ]);
      if (mounted)
        setState(
          () => {
            cats = rows(data[0]['items']),
            videos = rows(data[1]['items']),
            people = search.text.isEmpty ? [] : rows(data[2]['items']),
          },
        );
    });
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext c) => RefreshIndicator(
    onRefresh: load,
    child: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            if (Navigator.of(c).canPop())
              IconButton(
                onPressed: () => Navigator.pop(c),
                icon: const Icon(Icons.arrow_back_rounded),
              ),
            Expanded(
              child: Text(
                txt('Gundua', 'Discover'),
                style: const TextStyle(
                  fontSize: 27,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),
        Card(
          color: panel,
          child: ListTile(
            leading: const Icon(Icons.calendar_month_rounded,color:gold),
            title: Text(txt('Ratiba ya TV','Programme guide')),
            subtitle: Text(txt('Vipindi vilivyopangwa','Curated published episodes')),
            trailing: const Icon(Icons.chevron_right),
            onTap:()=>Navigator.push(c,MaterialPageRoute(builder:(_)=>const ProgrammePage())),
          ),
        ),
        const SizedBox(height: 14),
        TextField(
          controller: search,
          onSubmitted: (_) => load(),
          decoration: InputDecoration(
            hintText: txt(
              'Tafuta video au creator',
              'Search videos or creators',
            ),
            suffixIcon: IconButton(
              onPressed: load,
              icon: const Icon(Icons.search),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 7,
          children: [
            ChoiceChip(
              label: Text(txt('Zote', 'All')),
              selected: category.isEmpty,
              onSelected: (_) {
                category = '';
                load();
              },
            ),
            for (final cat in cats)
              ChoiceChip(
                label: Text(str(cat[api.language])),
                selected: category == cat['id'],
                onSelected: (_) {
                  category = str(cat['id']);
                  load();
                },
              ),
          ],
        ),
        if (loading) const LinearProgressIndicator(),
        for (final person in people)
          ListTile(
            leading: personAvatar(person, 22),
            title: Text(str(person['name'])),
            subtitle: Text('@${person['username']}'),
            onTap: () => Navigator.push(
              c,
              MaterialPageRoute(
                builder: (_) => PublicProfile(id: str(person['id'])),
              ),
            ),
          ),
        const SizedBox(height: 15),
        if (videos.isNotEmpty) clipGrid(c, videos),
      ],
    ),
  );
}

class ProgrammePage extends StatefulWidget {
  const ProgrammePage({super.key});
  @override State<ProgrammePage> createState()=>_ProgrammePageState();
}
class _ProgrammePageState extends State<ProgrammePage> {
  List<Data> items=[];bool loading=true;String error='';
  @override void initState(){super.initState();load();}
  Future<void> load()async{
    if(mounted)setState((){loading=true;error='';});
    try{final r=await api.request('/programmes');if(mounted)setState(()=>items=rows(r['items']));}
    catch(e){if(mounted)setState(()=>error=str(e));}
    finally{if(mounted)setState(()=>loading=false);}
  }
  String localDate(dynamic value){
    final sec=int.tryParse(str(value))??0;return DateTime.fromMillisecondsSinceEpoch(sec*1000,isUtc:true).toLocal().toString().substring(0,16);
  }
  @override Widget build(BuildContext c)=>Scaffold(
    appBar:AppBar(title:Text(txt('Ratiba ya TV','Programme guide'))),
    body:RefreshIndicator(onRefresh:load,child:ListView(
      physics:const AlwaysScrollableScrollPhysics(),padding:const EdgeInsets.all(16),children:[
        Text(txt('Vipindi vilivyochapishwa, kwa saa ya kifaa chako. Si matangazo ya moja kwa moja.','Published episodes in your device time. Not a live broadcast.'),style:const TextStyle(color:muted)),
        const SizedBox(height:12),
        if(loading)const LinearProgressIndicator(),
        if(error.isNotEmpty)Text(error),
        if(!loading&&error.isEmpty&&items.isEmpty)Text(txt('Hakuna vipindi vilivyopangwa.','No programmes scheduled.')),
        for(final item in items)Card(child:ListTile(
          leading:const Icon(Icons.play_circle_outline,color:gold),
          title:Text(str(item['title'])),
          subtitle:Text('${localDate(item['starts_at'])} · @${item['username']}'),
          trailing:const Icon(Icons.chevron_right),
          onTap:()=>protect(c,()async{
            final result=await api.request('/videos/${Uri.encodeComponent(str(item['video_id']))}');
            final video=Map<String,dynamic>.from(result['video'] as Map);
            if(c.mounted)await Navigator.push(c,MaterialPageRoute(builder:(_)=>Scaffold(appBar:AppBar(title:Text(str(video['title']))),body:VideoPanel(video:video,active:true))));
          }),
        )),
      ],
    )),
  );
}

Widget videoTile(BuildContext c, Data v) => Card(
  color: panel,
  child: ListTile(
    leading: const Icon(Icons.play_circle_fill, color: mint, size: 34),
    title: Text(str(v['title'])),
    subtitle: Text(
      '@${v['username']} · ${count(v['views'])} ${txt('mitazamo', 'views')}',
    ),
    trailing: const Icon(Icons.chevron_right),
    onTap: () => Navigator.push(
      c,
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Almukhbity TV')),
          body: VideoPanel(video: v, active: true),
        ),
      ),
    ),
  ),
);

Future<Uint8List?> clipCover(Data video) {
  final videoId=str(video['id']);
  if(video['status']!='published' || !yes(video['has_poster']) || videoId.isEmpty || api.base.isEmpty) return Future.value(null);
  return api.poster(videoId);
}

class ClipCover extends StatefulWidget {
  final Data video;
  const ClipCover({required this.video, super.key});
  @override
  State<ClipCover> createState()=>_ClipCoverState();
}
class _ClipCoverState extends State<ClipCover> {
  late Future<Uint8List?> image;
  @override void initState(){super.initState();image=clipCover(widget.video);}
  @override void didUpdateWidget(covariant ClipCover old){super.didUpdateWidget(old);if(old.video['id']!=widget.video['id'] || old.video['has_poster']!=widget.video['has_poster'])image=clipCover(widget.video);}
  @override
  Widget build(BuildContext context) => FutureBuilder<Uint8List?>(
    future:image,
    builder: (c, s) => s.data == null
        ? const SizedBox.expand()
        : Image.memory(s.data!, fit: BoxFit.cover, gaplessPlayback: true),
  );
}

Widget clipGrid(
  BuildContext c,
  List<Data> videos, {
  Future<void> Function(Data)? onManage,
}) => GridView.builder(
  shrinkWrap: true,
  physics: const NeverScrollableScrollPhysics(),
  itemCount: videos.length,
  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
    crossAxisCount: 3,
    crossAxisSpacing: 3,
    mainAxisSpacing: 3,
    childAspectRatio: .64,
  ),
  itemBuilder: (_, i) {
    final v = videos[i];
    final published = v['status'] == 'published';
    return Material(
      color: panel,
      borderRadius: BorderRadius.circular(7),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: published
            ? () => Navigator.push(
                c,
                MaterialPageRoute(
                  builder: (_) => Scaffold(
                    appBar: AppBar(title: Text(str(v['title']))),
                    body: VideoPanel(video: v, active: true),
                  ),
                ),
              )
            : onManage == null
            ? null
            : () => onManage(v),
        onLongPress: onManage == null ? null : () => onManage(v),
        child: Stack(
          fit: StackFit.expand,
          children: [
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xff243d2c), Color(0xff0a100c)],
                ),
              ),
            ),
            if (published) ClipCover(video: v),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.center,
                  end: Alignment.bottomCenter,
                  colors: [Colors.transparent, Color(0xb9000000)],
                ),
              ),
            ),
            if (!published)
              const Center(
                child: Icon(Icons.hourglass_top_rounded, color: gold, size: 29),
              ),
            Positioned(
              left: 6,
              right: 6,
              bottom: 6,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    str(v['title']),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    published ? '▷ ${count(v['views'])}' : str(v['status']),
                    style: const TextStyle(fontSize: 11, color: Colors.white70),
                  ),
                ],
              ),
            ),
            if (onManage != null)
              Positioned(
                top: 0,
                right: 0,
                child: IconButton(
                  tooltip: txt('Chaguo', 'Options'),
                  onPressed: () => onManage(v),
                  icon: const Icon(
                    Icons.more_vert,
                    size: 19,
                    color: Colors.white,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  },
);

class UploadPage extends StatefulWidget {
  final VoidCallback onDone;
  final ValueChanged<bool>? onBusy;
  const UploadPage({required this.onDone, this.onBusy, super.key});
  @override
  State<UploadPage> createState() => _UploadState();
}

class _UploadState extends State<UploadPage> {
  final title = TextEditingController(),
      desc = TextEditingController(),
      tags = TextEditingController();
  List<Data> cats = [];
  XFile? file;
  String? category;
  bool comments = true, busy = false;
  double progress = 0;
  String stage = '', previewError = '', uploadError = '';
  VideoPlayerController? preview;
  int selectedGeneration = 0;
  @override
  void initState() {
    super.initState();
    api
        .request('/categories')
        .then((d) {
          if (mounted) setState(() => cats = rows(d['items']));
        })
        .catchError((Object e) {
          if (mounted) toast(context, e);
        });
  }

  @override
  void dispose() {
    selectedGeneration++;
    preview?.dispose();
    title.dispose();
    desc.dispose();
    tags.dispose();
    super.dispose();
  }

  Future<void> choose(ImageSource source) async {
    await protect(context, () async {
      final selected = await ImagePicker().pickVideo(source: source);
      if (selected == null || !mounted) return;
      final g = ++selectedGeneration;
      await preview?.dispose();
      if (!mounted || g != selectedGeneration) return;
      setState(() {
        file = selected;
        preview = null;
        previewError = '';
        progress = 0;
        stage = '';
        uploadError = '';
      });
      final controller = VideoPlayerController.file(File(selected.path));
      try {
        await controller.initialize();
        if (controller.value.size.width <= 0 ||
            controller.value.size.height <= 0) {
          throw Exception('No playable video image');
        }
        if (!mounted || g != selectedGeneration) {
          await controller.dispose();
          return;
        }
        setState(() => preview = controller);
      } catch (_) {
        await controller.dispose();
        if (mounted && g == selectedGeneration)
          setState(
            () => previewError = txt(
              'Hakikisho halipatikani; app itajaribu kubadili video.',
              'Preview is unavailable; the app will try converting the video.',
            ),
          );
      }
    });
  }

  Future<void> publish() async {
    if (file == null || busy) return;
    await preview?.pause();
    if (!mounted) return;
    setState(
      () => {busy = true, progress = 0, stage = txt('Inaandaa…', 'Preparing…')},
    );
    widget.onBusy?.call(true);
    setState(() => uploadError = '');
    try {
      await api.upload(
        file!,
        {
          'title': title.text,
          'description': desc.text,
          'category': category,
          'tags': tags.text,
          'language': api.language,
          'comments': comments,
          'rights': true,
        },
        (v) {
          if (mounted) setState(() => progress = v);
        },
        onStage: (s) {
          if (mounted) setState(() => stage = s);
        },
        forceConversion: previewError.isNotEmpty,
      );
      if (mounted) {
        toast(context, txt('Video imechapishwa', 'Video published'));
        widget.onBusy?.call(false);
        widget.onDone();
      }
    } catch (e) {
      if (mounted)
        setState(() => uploadError = str(e).replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) {
        setState(() => busy = false);
        widget.onBusy?.call(false);
      }
    }
  }

  @override
  Widget build(BuildContext c) => !api.signedIn
      ? Empty(
          txt('Chapisha video', 'Publish a video'),
          txt('Ingia ili kupakia video.', 'Sign in to upload.'),
          retry: () async {
            await mustLogin(c);
          },
        )
      : Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(18, 18, 18, 26),
                children: [
                  Text(
                    file == null
                        ? txt('Unda video', 'Create a video')
                        : txt('Hakiki video', 'Review video'),
                    style: const TextStyle(
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 14),
                  if (file == null)
                    Text(
                      txt(
                        'Chagua video kutoka kwenye kifaa au fungua kamera.',
                        'Choose a video from your device or open the camera.',
                      ),
                      style: const TextStyle(color: muted),
                    ),
                  const SizedBox(height: 12),
                  Text(
                    txt(
                      'Kikomo: 200 MB baada ya conversion.',
                      'Upload limit: 200 MB after conversion.',
                    ),
                    style: const TextStyle(color: muted, fontSize: 12),
                  ),
                  const SizedBox(height: 12),
                  if (file == null)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        vertical: 46,
                        horizontal: 18,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xff101312),
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(color: const Color(0xff39483b)),
                      ),
                      child: Column(
                        children: [
                          Container(
                            width: 88,
                            height: 88,
                            decoration: BoxDecoration(
                              color: mint.withOpacity(.12),
                              borderRadius: BorderRadius.circular(25),
                            ),
                            child: const Icon(
                              Icons.video_library_outlined,
                              size: 46,
                              color: mint,
                            ),
                          ),
                          const SizedBox(height: 18),
                          Text(
                            txt(
                              'Chagua au rekodi video',
                              'Choose or record a video',
                            ),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 21,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          const SizedBox(height: 16),
                          FilledButton.icon(
                            onPressed: busy
                                ? null
                                : () => choose(ImageSource.gallery),
                            icon: const Icon(Icons.video_library_outlined),
                            label: Text(txt('Chagua video', 'Choose video')),
                          ),
                          OutlinedButton.icon(
                            onPressed: busy
                                ? null
                                : () => choose(ImageSource.camera),
                            icon: const Icon(Icons.videocam_outlined),
                            label: Text(txt('Rekodi', 'Record')),
                          ),
                        ],
                      ),
                    )
                  else ...[
                    if (preview?.value.isInitialized == true)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(20),
                        child: Container(
                          height: MediaQuery.sizeOf(c).height * .46,
                          color: Colors.black,
                          child: Stack(
                            alignment: Alignment.center,
                            children: [
                              AspectRatio(
                                aspectRatio: preview!.value.aspectRatio,
                                child: VideoPlayer(preview!),
                              ),
                              IconButton.filledTonal(
                                onPressed: busy
                                    ? null
                                    : () async {
                                        if (preview!.value.isPlaying) {
                                          await preview!.pause();
                                        } else {
                                          await preview!.play();
                                        }
                                        if (mounted) setState(() {});
                                      },
                                icon: Icon(
                                  preview!.value.isPlaying
                                      ? Icons.pause
                                      : Icons.play_arrow,
                                  size: 32,
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                    else
                      Container(
                        padding: const EdgeInsets.all(22),
                        decoration: BoxDecoration(
                          color: panel,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Column(
                          children: [
                            const Icon(
                              Icons.video_file_outlined,
                              color: mint,
                              size: 46,
                            ),
                            const SizedBox(height: 12),
                            Text(
                              previewError.isEmpty
                                  ? txt('Inaandaa video…', 'Preparing video…')
                                  : previewError,
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            file!.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        TextButton(
                          onPressed: busy
                              ? null
                              : () => choose(ImageSource.gallery),
                          child: Text(txt('Badilisha', 'Change')),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 14),
                  if (file != null)
                    ExpansionTile(
                      tilePadding: const EdgeInsets.symmetric(horizontal: 12),
                      title: Text(
                        txt('Maelezo zaidi (hiari)', 'More details (optional)'),
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      childrenPadding: const EdgeInsets.all(8),
                      children: [
                        TextField(
                          controller: title,
                          maxLength: 140,
                          enabled: !busy,
                          decoration: InputDecoration(
                            labelText: txt(
                              'Kichwa (hiari)',
                              'Title (optional)',
                            ),
                          ),
                        ),
                        TextField(
                          controller: desc,
                          maxLines: 3,
                          maxLength: 3000,
                          enabled: !busy,
                          decoration: InputDecoration(
                            labelText: txt(
                              'Caption (hiari)',
                              'Caption (optional)',
                            ),
                          ),
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<String>(
                          value: category,
                          items: [
                            DropdownMenuItem(
                              value: null,
                              child: Text(
                                txt('Chaguo la kawaida', 'Default topic'),
                              ),
                            ),
                            for (final cat in cats)
                              DropdownMenuItem(
                                value: str(cat['id']),
                                child: Text(str(cat[api.language])),
                              ),
                          ],
                          onChanged: busy
                              ? null
                              : (v) => setState(() => category = v),
                          decoration: InputDecoration(
                            labelText: txt('Kundi (hiari)', 'Topic (optional)'),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: tags,
                          enabled: !busy,
                          decoration: const InputDecoration(
                            labelText: 'Hashtags',
                          ),
                        ),
                        SwitchListTile(
                          value: comments,
                          onChanged: busy
                              ? null
                              : (v) => setState(() => comments = v),
                          title: Text(txt('Ruhusu maoni', 'Allow comments')),
                        ),
                      ],
                    ),
                  const SizedBox(height: 16),
                  if (uploadError.isNotEmpty) ...[
                    Text(
                      uploadError,
                      style: const TextStyle(color: Color(0xffff8982)),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      txt(
                        'Video yako haijaondolewa. Bonyeza Chapisha kujaribu tena.',
                        'Your video is still selected. Tap Publish to retry.',
                      ),
                      style: const TextStyle(color: muted),
                    ),
                  ],
                  if (busy) ...[
                    Text(
                      '$stage ${(progress * 100).round()}%',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 10),
                    LinearProgressIndicator(
                      value: progress == 0 ? null : progress,
                    ),
                  ],
                  const SizedBox(height: 14),
                ],
              ),
            ),
            if (file != null)
              DecoratedBox(
                decoration: const BoxDecoration(
                  color: bg,
                  border: Border(top: BorderSide(color: Color(0xff27302a))),
                ),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(18, 12, 18, 14),
                  child: Column(
                    children: [
                      FilledButton.icon(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(52),
                          backgroundColor: mint,
                          foregroundColor: bg,
                        ),
                        onPressed: busy ? null : publish,
                        icon: const Icon(Icons.upload_rounded),
                        label: Text(
                          busy ? stage : txt('Chapisha video', 'Publish video'),
                        ),
                      ),
                      const SizedBox(height: 7),
                      Text(
                        txt(
                          'Unathibitisha una ruhusa ya kushiriki video hii.',
                          'You confirm you have permission to share this video.',
                        ),
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 10, color: muted),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        );
}

class InboxPage extends StatefulWidget {
  const InboxPage({super.key});
  @override
  State<InboxPage> createState() => _InboxState();
}

class _InboxState extends State<InboxPage> {
  List<Data> items = [], messages = [];
  bool loading = true;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    if (!api.signedIn) {
      if (mounted) setState(() => loading = false);
      return;
    }
    if (mounted) setState(() => loading = true);
    await protect(context, () async {
      final data = await Future.wait([
        api.request('/notifications'),
        api.request('/messages'),
      ]);
      if (mounted)
        setState(() {
          items = rows(data[0]['items']);
          messages = rows(data[1]['items']);
        });
    });
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext c) => !api.signedIn
      ? Empty(
          txt('Taarifa', 'Inbox'),
          txt(
            'Ingia kuona taarifa na ujumbe.',
            'Sign in to see notifications and messages.',
          ),
          retry: () async {
            if (await mustLogin(c)) load();
          },
        )
      : RefreshIndicator(
          onRefresh: load,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      txt('Ujumbe', 'Messages'),
                      style: const TextStyle(
                        fontSize: 25,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  IconButton(onPressed: load, icon: const Icon(Icons.refresh)),
                ],
              ),
              Text(
                txt(
                  'Ujumbe unaruhusiwa kwa watumiaji wanaofuatana.',
                  'Messages are available to people who follow each other.',
                ),
                style: const TextStyle(color: muted),
              ),
              if (loading) const LinearProgressIndicator(),
              if (!loading && messages.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(15),
                  child: Text(
                    txt('Hakuna mazungumzo bado.', 'No conversations yet.'),
                    style: const TextStyle(color: muted),
                  ),
                ),
              for (final m in messages)
                ListTile(
                  leading: const CircleAvatar(child: Icon(Icons.person)),
                  title: Text(str(m['name'])),
                  subtitle: Text(
                    str(m['last_message']),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  trailing: Text(
                    str(m['unread']) == '0' ? '' : str(m['unread']),
                    style: const TextStyle(color: mint),
                  ),
                  onTap: () async {
                    await Navigator.push(
                      c,
                      MaterialPageRoute(builder: (_) => ChatPage(peer: m)),
                    );
                    load();
                  },
                ),
              const Divider(),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      txt('Taarifa', 'Notifications'),
                      style: const TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  TextButton(
                    onPressed: () async {
                      await protect(c, () async {
                        await api.request(
                          '/notifications/read',
                          method: 'POST',
                          body: {},
                        );
                        await load();
                      });
                    },
                    child: Text(txt('Soma zote', 'Mark all read')),
                  ),
                ],
              ),
              for (final n in items)
                ListTile(
                  leading: Icon(
                    n['read_at'] == null
                        ? Icons.notifications_active
                        : Icons.notifications_none,
                    color: mint,
                  ),
                  title: Text(
                    str(n['message'] ?? '${n['actor'] ?? ''} · ${n['type']}'),
                  ),
                ),
            ],
          ),
        );
}

class ChatPage extends StatefulWidget {
  final Data peer;
  const ChatPage({required this.peer, super.key});
  @override
  State<ChatPage> createState() => _ChatState();
}

class _ChatState extends State<ChatPage> {
  final ctl = TextEditingController();
  List<Data> messages = [];
  bool loading = true, busy = false;
  String get path => '/messages/${widget.peer['id']}';
  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    ctl.dispose();
    super.dispose();
  }

  Future<void> load() async {
    await protect(context, () async {
      final data = await api.request(path);
      if (mounted) setState(() => messages = rows(data['items']));
      await api.request(path, method: 'PATCH', body: {});
    });
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext c) => Scaffold(
    appBar: AppBar(
      title: Text(str(widget.peer['name'])),
      actions: [IconButton(onPressed: load, icon: const Icon(Icons.refresh))],
    ),
    body: SafeArea(
      child: Column(
        children: [
          Expanded(
            child: loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: load,
                    child: ListView(
                      padding: const EdgeInsets.all(14),
                      children: [
                        for (final m in messages)
                          Align(
                            alignment: m['sender_id'] == api.user?['id']
                                ? Alignment.centerRight
                                : Alignment.centerLeft,
                            child: Card(
                              color: m['sender_id'] == api.user?['id']
                                  ? const Color(0xff3a6338)
                                  : panel,
                              child: InkWell(
                                onLongPress: m['sender_id'] == api.user?['id']
                                    ? null
                                    : () => report(c, 'message', str(m['id'])),
                                child: Padding(
                                  padding: const EdgeInsets.all(13),
                                  child: Text(str(m['body'])),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
          ),
          Padding(
            padding: const EdgeInsets.all(10),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: ctl,
                    maxLength: 2000,
                    decoration: InputDecoration(
                      hintText: txt('Andika ujumbe…', 'Write a message…'),
                      counterText: '',
                    ),
                  ),
                ),
                IconButton(
                  onPressed: busy
                      ? null
                      : () async {
                          if (ctl.text.trim().isEmpty) return;
                          setState(() => busy = true);
                          await protect(c, () async {
                            await api.request(
                              path,
                              method: 'POST',
                              body: {'body': ctl.text},
                            );
                            ctl.clear();
                            await load();
                          });
                          if (mounted) setState(() => busy = false);
                        },
                  icon: const Icon(Icons.send, color: mint),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key});
  @override
  State<ProfilePage> createState() => _ProfileState();
}

class _ProfileState extends State<ProfilePage> {
  List<Data> videos = [];
  Data? profile, analytics;
  String mode = 'mine';
  bool loading = true;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    if (!api.signedIn) {
      if (mounted) setState(() => loading = false);
      return;
    }
    if (mounted) setState(() => loading = true);
    await protect(context, () async {
      final d = await Future.wait([
        api.request('/users/${api.user!['id']}'),
        api.request('/feed?mode=$mode'),
        api.request('/creator/analytics'),
      ]);
      if (mounted)
        setState(() {
          profile = Map<String, dynamic>.from(d[0]['profile']);
          videos = rows(d[1]['items']);
          analytics = Map<String, dynamic>.from(d[2]['totals']);
        });
    });
    if (mounted) setState(() => loading = false);
  }

  Future<void> changePhoto() async {
    final option = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: Wrap(
          children: [
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: Text(txt('Chagua picha', 'Choose photo')),
              onTap: () => Navigator.pop(c, 'gallery'),
            ),
            if (str(api.user?['avatar']).isNotEmpty)
              ListTile(
                leading: const Icon(Icons.delete_outline),
                title: Text(txt('Ondoa picha', 'Remove photo')),
                onTap: () => Navigator.pop(c, 'remove'),
              ),
          ],
        ),
      ),
    );
    if (!mounted || option == null) return;
    await protect(context, () async {
      if (option == 'remove') {
        await api.removeAvatar();
        return;
      }
      final photo = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 384,
        maxHeight: 384,
        imageQuality: 78,
      );
      if (photo == null) return;
      await api.setAvatar(photo);
      if (mounted) toast(context, txt('Picha imehifadhiwa', 'Photo saved'));
    });
    if (mounted) await load();
  }

  Future<void> edit() async {
    final n = TextEditingController(text: str(api.user?['name'])),
        b = TextEditingController(text: str(api.user?['bio']));
    final accepted = await showDialog<bool>(
      context: context,
      builder: (x) => AlertDialog(
        title: Text(txt('Hariri wasifu', 'Edit profile')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: n,
              decoration: InputDecoration(labelText: txt('Jina', 'Name')),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: b,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Bio'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(x, false),
            child: Text(txt('Ghairi', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(x, true),
            child: Text(txt('Hifadhi', 'Save')),
          ),
        ],
      ),
    );
    if (accepted == true && mounted) {
      await protect(context, () async {
        final d = await api.request(
          '/me',
          method: 'PATCH',
          body: {'name': n.text, 'bio': b.text, 'language': api.language},
        );
        api.user = Map<String, dynamic>.from(d['user']);
        await load();
      });
    }
    n.dispose();
    b.dispose();
  }

  Future<void> deleteAccount() async {
    final p = TextEditingController();
    final accept = await showDialog<bool>(
      context: context,
      builder: (x) => AlertDialog(
        title: Text(txt('Futa akaunti kabisa?', 'Permanently delete account?')),
        content: TextField(
          controller: p,
          obscureText: true,
          decoration: InputDecoration(labelText: txt('Nenosiri', 'Password')),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(x, false),
            child: Text(txt('Ghairi', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(x, true),
            child: Text(txt('Futa', 'Delete')),
          ),
        ],
      ),
    );
    if (accept == true && mounted)
      await protect(context, () async {
        await api.request('/me', method: 'DELETE', body: {'password': p.text});
        await api.clearLocalSession();
      });
    p.dispose();
  }

  Future<void> manageVideo(Data v) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: Wrap(
          children: [
            ListTile(
              leading: const Icon(Icons.info_outline),
              title: Text(txt('Angalia hali', 'Check status')),
              onTap: () => Navigator.pop(c, 'status'),
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.orange),
              title: Text(txt('Futa video', 'Delete video')),
              onTap: () => Navigator.pop(c, 'delete'),
            ),
          ],
        ),
      ),
    );
    if (!mounted || choice == null) return;
    if (choice == 'status') {
      await protect(context, () async {
        await api.request('/videos/${v['id']}/status');
        await load();
      });
      return;
    }
    final confirm = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(txt('Futa video?', 'Delete video?')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: Text(txt('Ghairi', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            child: Text(txt('Futa', 'Delete')),
          ),
        ],
      ),
    );
    if (confirm == true && mounted)
      await protect(context, () async {
        await api.request('/videos/${v['id']}', method: 'DELETE');
        await load();
      });
  }

  void settings() {
    showModalBottomSheet(
      context: context,
      builder: (c) => SafeArea(
        child: Wrap(
          children: [
            ListTile(
              leading: const Icon(Icons.language),
              title: Text(api.language == 'sw' ? 'English' : 'Kiswahili'),
              onTap: () {
                Navigator.pop(c);
                protect(
                  context,
                  () => api.setLanguage(api.language == 'sw' ? 'en' : 'sw'),
                );
              },
            ),
            ListTile(
              leading: const Icon(Icons.bar_chart),
              title: Text(txt('Takwimu za creator', 'Creator analytics')),
              subtitle: Text(
                '${count(analytics?['videos'])} videos · ${count(analytics?['views'])} views · ${count(analytics?['watch_seconds'])} s',
              ),
            ),
            ListTile(
              leading: const Icon(Icons.logout),
              title: Text(txt('Toka', 'Sign out')),
              onTap: () {
                Navigator.pop(c);
                protect(context, api.signOut);
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.orange),
              title: Text(txt('Futa akaunti', 'Delete account')),
              onTap: () {
                Navigator.pop(c);
                deleteAccount();
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext c) => !api.signedIn
      ? ListView(
          padding: const EdgeInsets.all(20),
          children: [
            const SizedBox(height: 40),
            Center(child: brandLockup(width: 245)),
            const SizedBox(height: 20),

            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                if (await mustLogin(c)) load();
              },
              child: Text(txt('Ingia au jisajili', 'Sign in or register')),
            ),
            OutlinedButton(
              onPressed: () =>
                  api.setLanguage(api.language == 'sw' ? 'en' : 'sw'),
              child: Text(api.language == 'sw' ? 'English' : 'Kiswahili'),
            ),
          ],
        )
      : RefreshIndicator(
          onRefresh: load,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(10, 8, 10, 20),
            children: [
              Row(
                children: [
                  const SizedBox(width: 48),
                  Expanded(
                    child: Text(
                      '@${api.user?['username']}',
                      textAlign: TextAlign.center,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: txt('Mipangilio', 'Settings'),
                    onPressed: settings,
                    icon: const Icon(Icons.menu_rounded, size: 28),
                  ),
                ],
              ),
              Center(
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    personAvatar(api.user, 44),
                    Positioned(
                      bottom: -2,
                      right: -5,
                      child: Semantics(
                        button: true,
                        label: txt('Badilisha picha', 'Change photo'),
                        child: InkWell(
                          onTap: changePhoto,
                          customBorder: const CircleBorder(),
                          child: Container(
                            width: 33,
                            height: 33,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: mint,
                              border: Border.all(color: bg, width: 2.5),
                            ),
                            child: const Icon(
                              Icons.camera_alt_rounded,
                              color: bg,
                              size: 18,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 9),
              Text(
                str(api.user?['name']),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  stat(
                    count(profile?['following']),
                    txt('Nafuata', 'Following'),
                  ),
                  stat(
                    count(profile?['followers']),
                    txt('Wafuasi', 'Followers'),
                  ),
                  stat(count(analytics?['likes']), 'Likes'),
                ],
              ),
              const SizedBox(height: 16),
              Center(
                child: OutlinedButton.icon(
                  onPressed: edit,
                  icon: const Icon(Icons.edit_outlined, size: 18),
                  label: Text(txt('Hariri wasifu', 'Edit profile')),
                ),
              ),
              if (str(api.user?['bio']).isNotEmpty)
                Padding(
                  padding: const EdgeInsets.all(10),
                  child: Text(
                    str(api.user?['bio']),
                    textAlign: TextAlign.center,
                  ),
                ),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  for (final t in [
                    ('mine', Icons.grid_on_rounded, txt('Video', 'Posts')),
                    (
                      'saved',
                      Icons.bookmark_border_rounded,
                      txt('Hifadhi', 'Saved'),
                    ),
                    ('liked', Icons.favorite_border_rounded, 'Likes'),
                  ])
                    Expanded(
                      child: InkWell(
                        onTap: () {
                          mode = t.$1;
                          load();
                        },
                        child: Column(
                          children: [
                            Icon(
                              t.$2,
                              color: mode == t.$1 ? mint : muted,
                              size: 25,
                            ),
                            const SizedBox(height: 3),
                            Text(
                              t.$3,
                              style: TextStyle(
                                fontSize: 11,
                                color: mode == t.$1 ? mint : muted,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Container(
                              height: 2,
                              color: mode == t.$1 ? mint : Colors.transparent,
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
              const Divider(height: 1),
              if (loading)
                const LinearProgressIndicator()
              else if (videos.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    txt('Hakuna video hapa bado.', 'No videos here yet.'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: muted),
                  ),
                )
              else
                clipGrid(
                  c,
                  videos,
                  onManage: mode == 'mine' ? manageVideo : null,
                ),
            ],
          ),
        );
}

Widget stat(String value, String label) => Column(
  children: [
    Text(
      value,
      style: const TextStyle(
        fontSize: 22,
        fontWeight: FontWeight.bold,
        color: mint,
      ),
    ),
    Text(label, style: const TextStyle(color: muted, fontSize: 12)),
  ],
);

class PublicProfile extends StatefulWidget {
  final String id;
  const PublicProfile({required this.id, super.key});
  @override
  State<PublicProfile> createState() => _PublicProfileState();
}

class _PublicProfileState extends State<PublicProfile> {
  Data? p;
  List<Data> videos = [];
  bool loading = true;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    await protect(context, () async {
      final d = await Future.wait([
        api.request('/users/${widget.id}'),
        api.request('/feed?mode=latest&creator=${widget.id}'),
      ]);
      if (mounted)
        setState(() {
          p = Map<String, dynamic>.from(d[0]['profile']);
          videos = rows(d[1]['items']);
        });
    });
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext c) => Scaffold(
    appBar: AppBar(title: Text(str(p?['name']))),
    body: loading
        ? const Center(child: CircularProgressIndicator())
        : p == null
        ? Empty(
            txt('Wasifu haupatikani', 'Profile unavailable'),
            txt('Jaribu tena baadaye.', 'Try again later.'),
          )
        : ListView(
            padding: const EdgeInsets.all(18),
            children: [
              Center(child: personAvatar(p, 40)),
              const SizedBox(height: 12),
              Text(
                str(p?['name']),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 25,
                  fontWeight: FontWeight.bold,
                ),
              ),
              Text(
                '@${p?['username']}',
                textAlign: TextAlign.center,
                style: const TextStyle(color: mint),
              ),
              Text(str(p?['bio']), textAlign: TextAlign.center),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  stat(count(p?['followers']), txt('Wafuasi', 'Followers')),
                  stat(count(p?['following']), txt('Unaowafuata', 'Following')),
                ],
              ),
              if (api.user?['id'] != widget.id)
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 8,
                  children: [
                    FilledButton(
                      onPressed: () async {
                        if (await mustLogin(c))
                          await protect(c, () async {
                            await api.request(
                              '/users/${widget.id}/follow',
                              method: yes(p?['isFollowing']) ? 'DELETE' : 'PUT',
                            );
                            await load();
                          });
                      },
                      child: Text(
                        yes(p?['isFollowing'])
                            ? txt('Unafuata', 'Following')
                            : txt('Fuata', 'Follow'),
                      ),
                    ),
                    OutlinedButton(
                      onPressed: () async {
                        if (await mustLogin(c) && c.mounted)
                          Navigator.push(
                            c,
                            MaterialPageRoute(
                              builder: (_) => ChatPage(peer: p!),
                            ),
                          );
                      },
                      child: Text(txt('Ujumbe', 'Message')),
                    ),
                    OutlinedButton(
                      onPressed: () async {
                        if (await mustLogin(c))
                          await protect(c, () async {
                            await api.request(
                              '/users/${widget.id}/block',
                              method: yes(p?['isBlocked']) ? 'DELETE' : 'PUT',
                            );
                            await load();
                          });
                      },
                      child: Text(
                        yes(p?['isBlocked'])
                            ? txt('Fungua', 'Unblock')
                            : txt('Zuia', 'Block'),
                      ),
                    ),
                    IconButton(
                      onPressed: () => report(c, 'user', widget.id),
                      icon: const Icon(Icons.flag_outlined),
                    ),
                  ],
                ),
              const Divider(),
              if (videos.isNotEmpty) clipGrid(c, videos),
            ],
          ),
  );
}
