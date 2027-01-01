import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

typedef Data = Map<String, dynamic>;
List<Data> rows(dynamic items) => (items as List? ?? []).map((e) => Map<String,dynamic>.from(e as Map)).toList();

class Api extends ChangeNotifier {
  final _store = const FlutterSecureStorage();
  String base = const String.fromEnvironment('API_BASE_URL', defaultValue: 'https://almukhbity-tv.tidatzacademy.workers.dev');
  String token = '';
  Data? user;
  String language = 'sw';
  bool ready = false;
  String t(String sw, String en) => language == 'sw' ? sw : en;
  bool get signedIn => user != null;
  static Uri validateBase(String raw) {
    final uri = Uri.tryParse(raw.trim());
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty || uri.userInfo.isNotEmpty || uri.hasQuery || uri.hasFragment || (uri.path.isNotEmpty && uri.path != '/')) {
      throw Exception('Use a valid HTTPS website address without a path.');
    }
    return Uri(scheme: 'https', host: uri.host, port: uri.hasPort ? uri.port : null);
  }
  Future<void> init() async {
    try {
      base = (await _store.read(key:'base')) ?? base;
      language = (await _store.read(key:'language')) ?? 'sw';
      token = (await _store.read(key:'token')) ?? '';
      if (base.isNotEmpty) {
        base = validateBase(base).toString();
        if (token.isNotEmpty) {
          try { final data = await request('/me'); user = data['user'] == null ? null : Map<String,dynamic>.from(data['user']); if (user == null) await clearToken(); } catch (_) {}
        }
      }
    } catch (_) { base=''; token=''; user=null; }
    ready = true; notifyListeners();
  }
  Future<void> setBase(String raw) async {
    final next = validateBase(raw).toString();
    if(next != base) { await clearToken(); base=next; }
    final health=await request('/health', auth:false);if(health['ok']!=true)throw Exception('This is not an Almukhbity TV server.');
    await _store.write(key:'base',value:base);
    notifyListeners();
  }
  Uri uri(String value) => Uri.parse(base).resolve(value);
  Map<String,String> get headers => {'X-Almukhbity-Client':'native',if(token.isNotEmpty) 'Authorization':'Bearer $token'};
  Future<Data> request(String path,{String method='GET',Data? body,bool auth=true}) async {
    if(base.isEmpty) throw Exception('Configure the server first.');
    final req = http.Request(method, uri('/api$path'));
    // Never follow redirects that could transmit credentials to another origin.
    req.followRedirects=false;
    req.headers.addAll(auth?headers:{'X-Almukhbity-Client':'native'});
    if(body!=null){req.headers['Content-Type']='application/json';req.body=jsonEncode(body);}
    final client=http.Client();
    try {
      final res=await http.Response.fromStream(await client.send(req).timeout(const Duration(seconds:30))).timeout(const Duration(seconds:30));
      final data=Map<String,dynamic>.from(jsonDecode(res.body) as Map);
      if(res.statusCode<200||res.statusCode>=300) {
        if(res.statusCode==401 && auth && token.isNotEmpty){await clearToken();notifyListeners();}
        throw Exception(data['error']??'Request failed (${res.statusCode})');
      }
      return data;
    } finally {client.close();}
  }
  Future<void> signIn(Data values,bool signup) async {
    final data=await request('/auth/${signup?'register':'login'}',method:'POST',body:{...values,'language':language},auth:false);
    token=data['token'] as String;user=Map<String,dynamic>.from(data['user']);await _store.write(key:'token',value:token);notifyListeners();
  }
  Future<void> clearLocalSession() async {await clearToken();notifyListeners();}
  Future<void> clearToken() async {token='';user=null;await _store.delete(key:'token');}
  Future<void> signOut() async {try{await request('/auth/logout',method:'POST',body:{});}finally{await clearToken();notifyListeners();}}
  Future<void> setLanguage(String value) async {language=value;await _store.write(key:'language',value:value);notifyListeners();if(user!=null){final data=await request('/me',method:'PATCH',body:{'name':user!['name'],'bio':user!['bio']??'','language':value});user=Map<String,dynamic>.from(data['user']);}}
  Future<Data> upload(XFile file,Data metadata,ValueChanged<double> progress) async {
    final size=await file.length(), config=await request('/config');
    final max=(config['provider']=='stream'?190:(config['maxUploadMb'] as num? ??25))*1024*1024;
    if(size<=0||size>max)throw Exception('Video size is outside the allowed limit.');
    final intent=await request('/videos',method:'POST',body:metadata);
    final stream=intent['provider']=='stream';
    final uploadUri=uri(intent['uploadUrl'] as String);
    if(stream && (uploadUri.scheme!='https'||uploadUri.host!='upload.videodelivery.net'))throw Exception('Invalid upload destination.');
    if(!stream && (uploadUri.scheme!=Uri.parse(base).scheme||uploadUri.authority!=Uri.parse(base).authority))throw Exception('Invalid upload destination.');
    final client=http.Client();
    try{
      if(stream){
        final req=http.MultipartRequest('POST',uploadUri)..followRedirects=false;
        req.files.add(http.MultipartFile('file',file.openRead(),size,filename:file.name));
        final response=await client.send(req).timeout(const Duration(minutes:8));await response.stream.drain<void>();
        if(response.statusCode<200||response.statusCode>=300)throw Exception('Stream upload failed (${response.statusCode}).');
      }else{
        final req=http.StreamedRequest('PUT',uploadUri)..followRedirects=false..contentLength=size;
        req.headers.addAll(headers);req.headers['Content-Type']='application/octet-stream';
        int sent=0;
        final future=client.send(req).timeout(const Duration(minutes:8));
        try { await for(final bytes in file.openRead()){req.sink.add(bytes);sent+=bytes.length;progress(sent/size);} await req.sink.close(); } catch(_){await req.sink.close();rethrow;}
        final response=await future;await response.stream.drain<void>();
        if(response.statusCode<200||response.statusCode>=300)throw Exception('Upload failed (${response.statusCode}).');
      }
      progress(1);return intent;
    }finally{client.close();}
  }
}
