import 'dart:convert';
import 'dart:typed_data';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

import 'video_prepare.dart';

typedef Data = Map<String, dynamic>;
List<Data> rows(dynamic items) => (items as List? ?? [])
    .map((e) => Map<String, dynamic>.from(e as Map))
    .toList();

class Api extends ChangeNotifier {
  final _store = const FlutterSecureStorage();
  String base = const String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://almukhbity-tv.tidatzacademy.workers.dev',
  );
  String token = '';
  Data? user;
  String language = 'sw';
  bool ready = false;
  String t(String sw, String en) => language == 'sw' ? sw : en;
  bool get signedIn => user != null;
  static Uri validateBase(String raw) {
    final uri = Uri.tryParse(raw.trim());
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment ||
        (uri.path.isNotEmpty && uri.path != '/')) {
      throw Exception('Use a valid HTTPS website address without a path.');
    }
    return Uri(
      scheme: 'https',
      host: uri.host,
      port: uri.hasPort ? uri.port : null,
    );
  }

  Future<void> init() async {
    try {
      base = (await _store.read(key: 'base')) ?? base;
      language = (await _store.read(key: 'language')) ?? 'sw';
      token = (await _store.read(key: 'token')) ?? '';
      if (base.isNotEmpty) {
        base = validateBase(base).toString();
        if (token.isNotEmpty) {
          try {
            final data = await request('/me');
            user = data['user'] == null
                ? null
                : Map<String, dynamic>.from(data['user']);
            if (user == null) await clearToken();
          } catch (_) {}
        }
      }
    } catch (_) {
      base = const String.fromEnvironment(
        'API_BASE_URL',
        defaultValue: 'https://almukhbity-tv.tidatzacademy.workers.dev',
      );
      token = '';
      user = null;
    }
    ready = true;
    notifyListeners();
  }

  Future<void> setBase(String raw) async {
    final next = validateBase(raw).toString();
    if (next != base) {
      await clearToken();
      base = next;
    }
    final health = await request('/health', auth: false);
    if (health['ok'] != true)
      throw Exception('This is not an Almukhbity TV server.');
    await _store.write(key: 'base', value: base);
    notifyListeners();
  }

  Uri uri(String value) => Uri.parse(base).resolve(value);
  Map<String, String> get headers => {
    'X-Almukhbity-Client': 'native',
    if (token.isNotEmpty) 'Authorization': 'Bearer $token',
  };
  Future<Data> request(
    String path, {
    String method = 'GET',
    Data? body,
    bool auth = true,
  }) async {
    if (base.isEmpty) throw Exception('Configure the server first.');
    final req = http.Request(method, uri('/api$path'));
    // Never follow redirects that could transmit credentials to another origin.
    req.followRedirects = false;
    req.headers.addAll(auth ? headers : {'X-Almukhbity-Client': 'native'});
    if (body != null) {
      req.headers['Content-Type'] = 'application/json';
      req.body = jsonEncode(body);
    }
    final client = http.Client();
    try {
      final res = await http.Response.fromStream(
        await client.send(req).timeout(const Duration(seconds: 30)),
      ).timeout(const Duration(seconds: 30));
      final data = Map<String, dynamic>.from(jsonDecode(res.body) as Map);
      if (res.statusCode < 200 || res.statusCode >= 300) {
        if (res.statusCode == 401 && auth && token.isNotEmpty) {
          await clearToken();
          notifyListeners();
        }
        throw Exception(data['error'] ?? 'Request failed (${res.statusCode})');
      }
      return data;
    } finally {
      client.close();
    }
  }

  Future<void> signIn(Data values, bool signup) async {
    final data = await request(
      '/auth/${signup ? 'register' : 'login'}',
      method: 'POST',
      body: {...values, 'language': language},
      auth: false,
    );
    token = data['token'] as String;
    user = Map<String, dynamic>.from(data['user']);
    await _store.write(key: 'token', value: token);
    notifyListeners();
  }

  Future<void> clearLocalSession() async {
    await clearToken();
    notifyListeners();
  }

  Future<void> clearToken() async {
    token = '';
    user = null;
    await _store.delete(key: 'token');
  }

  Future<void> signOut() async {
    try {
      await request('/auth/logout', method: 'POST', body: {});
    } finally {
      await clearToken();
      notifyListeners();
    }
  }

  Future<void> setLanguage(String value) async {
    language = value;
    await _store.write(key: 'language', value: value);
    notifyListeners();
    if (user != null) {
      final data = await request(
        '/me',
        method: 'PATCH',
        body: {
          'name': user!['name'],
          'bio': user!['bio'] ?? '',
          'language': value,
        },
      );
      user = Map<String, dynamic>.from(data['user']);
    }
  }

  Future<void> setAvatar(XFile photo) async {
    Uint8List? preparedImage;
    if(Platform.isAndroid){
      preparedImage=await const MethodChannel('tv.almukhbity/covers').invokeMethod<Uint8List>('localImage',{'path':photo.path}).timeout(const Duration(seconds:15));
      if(preparedImage==null || preparedImage.isEmpty)throw Exception(t('Picha haikuweza kubadilishwa.','Could not convert photo.'));
    }
    final size = preparedImage?.length ?? await photo.length();
    if (size <= 0 || size > 128 * 1024)
      throw Exception(
        t(
          'Picha ni kubwa sana. Chagua picha nyingine.',
          'Picture is too large. Choose a smaller photo.',
        ),
      );
    final req = http.Request('PUT', uri('/api/me/avatar'))
      ..followRedirects = false;
    req.headers.addAll(headers);
    req.headers['Content-Type'] = preparedImage!=null?'image/webp':'application/octet-stream';
    req.bodyBytes = preparedImage??await photo.readAsBytes();
    final client = http.Client();
    try {
      final response = await http.Response.fromStream(
        await client.send(req).timeout(const Duration(seconds: 30)),
      ).timeout(const Duration(seconds: 30));
      final data = Map<String, dynamic>.from(jsonDecode(response.body) as Map);
      if (response.statusCode < 200 || response.statusCode >= 300)
        throw Exception(data['error'] ?? 'Could not save profile photo');
      user = Map<String, dynamic>.from(data['user']);
      notifyListeners();
    } finally {
      client.close();
    }
  }

  Future<void> removeAvatar() async {
    final data = await request('/me/avatar', method: 'DELETE');
    user = Map<String, dynamic>.from(data['user']);
    notifyListeners();
  }

  Future<Uint8List?> poster(String videoId) async {
    final req=http.Request('GET',uri('/api/posters/${Uri.encodeComponent(videoId)}'))..followRedirects=false;
    req.headers.addAll(headers);
    final client=http.Client();
    try {
      final response=await http.Response.fromStream(await client.send(req).timeout(const Duration(seconds:10))).timeout(const Duration(seconds:10));
      if(response.statusCode!=200 || !['image/webp','image/jpeg'].contains(response.headers['content-type']) || response.bodyBytes.length>96*1024)return null;
      return response.bodyBytes;
    } catch (_) { return null; }
    finally {client.close();}
  }

  Future<void> _uploadPoster(String videoId,XFile file) async {
    if(!Platform.isAndroid)return;
    try {
      final image=await const MethodChannel('tv.almukhbity/covers').invokeMethod<Uint8List>('localPoster',{'path':file.path}).timeout(const Duration(seconds:15));
      if(image==null || image.isEmpty || image.length>96*1024)return;
      final req=http.Request('PUT',uri('/api/videos/${Uri.encodeComponent(videoId)}/poster'))..followRedirects=false;
      req.headers.addAll(headers);req.headers['Content-Type']='image/webp';req.bodyBytes=image;
      final client=http.Client();
      try {await http.Response.fromStream(await client.send(req).timeout(const Duration(seconds:10))).timeout(const Duration(seconds:10));}
      finally {client.close();}
    } catch (_) { /* optional poster does not discard a valid upload */ }
  }

  Future<Data> upload(
    XFile original,
    Data metadata,
    ValueChanged<double> progress, {
    ValueChanged<String>? onStage,
    bool forceConversion = false,
  }) async {
    final config = await request('/config');
    final chunked = config['chunkUpload'] == true;
    PreparedVideo? prepared;
    Data? intent;
    http.Client? client;
    try {
      prepared = await prepareUploadVideo(
        original,
        videoUploadBudget(config),
        t,
        progress,
        onStage: onStage,
        forceConversion: forceConversion,
      );
      final file = prepared.file;
      final size = prepared.size;
      onStage?.call(t('Inapakia video…', 'Uploading video…'));
      progress(0);
      intent = await request(
        '/videos',
        method: 'POST',
        body: {...metadata, if (chunked) 'size': size},
      );
      if(config['posterUpload']==true)await _uploadPoster(intent['id'].toString(),file);
      final stream = intent['provider'] == 'stream';
      final uploadUri = uri(intent['uploadUrl'] as String);
      if (stream &&
          (uploadUri.scheme != 'https' ||
              uploadUri.host != 'upload.videodelivery.net'))
        throw Exception('Invalid upload destination.');
      if (!stream &&
          (uploadUri.scheme != Uri.parse(base).scheme ||
              uploadUri.authority != Uri.parse(base).authority))
        throw Exception('Invalid upload destination.');
      final transport = http.Client();
      client = transport;
      if (intent['chunkUpload'] == true) {
        final block = (intent['chunkBytes'] as num).toInt();
        final mediaId = intent['id'];
        final total = (size + block - 1) ~/ block;
        int next = 0, sent = 0;
        Object? failure;
        Future<void> worker() async {
          while (next < total && failure == null) {
            final index = next++,
                offset = index * block,
                end = offset + block < size ? offset + block : size;
            try {
              final builder = BytesBuilder(copy: false);
              await for (final bytes in file.openRead(offset, end)) {
                builder.add(bytes);
              }
              final payload = builder.takeBytes();
              if (payload.length != end - offset)
                throw Exception('Could not read the complete video segment.');
              Object? last;
              for (int attempt = 0; attempt < 3; attempt++) {
                try {
                  final req = http.Request(
                    'PUT',
                    uri('/api/videos/$mediaId/chunk/$index'),
                  )..followRedirects = false;
                  req.headers.addAll(headers);
                  req.headers['Content-Type'] = 'application/octet-stream';
                  req.bodyBytes = payload;
                  final response = await http.Response.fromStream(
                    await transport
                        .send(req)
                        .timeout(const Duration(seconds: 45)),
                  ).timeout(const Duration(seconds: 45));
                  if (response.statusCode < 200 || response.statusCode >= 300)
                    throw Exception(
                      'Upload segment failed (${response.statusCode})',
                    );
                  last = null;
                  break;
                } catch (e) {
                  last = e;
                  if (attempt < 2)
                    await Future<void>.delayed(
                      Duration(milliseconds: 700 * (attempt + 1)),
                    );
                }
              }
              if (last != null) throw last;
              sent += payload.length;
              progress(sent / size);
            } catch (e) {
              failure ??= e;
            }
          }
        }

        await Future.wait(
          List.generate(total < 3 ? total : 3, (_) => worker()),
        );
        if (failure != null) throw failure!;
        onStage?.call(t('Inachapisha…', 'Publishing…'));
        await request(
          '/videos/${intent['id']}/complete',
          method: 'POST',
          body: {},
        );
      } else if (stream) {
        final req = http.MultipartRequest('POST', uploadUri)
          ..followRedirects = false;
        req.files.add(
          http.MultipartFile(
            'file',
            file.openRead(),
            size,
            filename: file.name,
          ),
        );
        final response = await transport
            .send(req)
            .timeout(const Duration(minutes: 8));
        await response.stream.drain<void>();
        if (response.statusCode < 200 || response.statusCode >= 300)
          throw Exception('Stream upload failed (${response.statusCode}).');
      } else {
        final req = http.StreamedRequest('PUT', uploadUri)
          ..followRedirects = false
          ..contentLength = size;
        req.headers.addAll(headers);
        req.headers['Content-Type'] = 'application/octet-stream';
        int sent = 0;
        final future = transport.send(req).timeout(const Duration(minutes: 8));
        try {
          await for (final bytes in file.openRead()) {
            req.sink.add(bytes);
            sent += bytes.length;
            progress(sent / size);
          }
          await req.sink.close();
        } catch (_) {
          await req.sink.close();
          rethrow;
        }
        final response = await future;
        await response.stream.drain<void>();
        if (response.statusCode < 200 || response.statusCode >= 300)
          throw Exception('Upload failed (${response.statusCode}).');
      }
      progress(1);
      return intent;
    } catch (e) {
      final failedIntent = intent;
      if (failedIntent != null && failedIntent['chunkUpload'] == true) {
        try {
          final status = await request('/videos/${failedIntent['id']}/status');
          if (status['status'] == 'published') {
            progress(1);
            return failedIntent;
          }
          if (status['status'] == 'processing')
            await request('/videos/${failedIntent['id']}', method: 'DELETE');
        } catch (_) {}
      }
      rethrow;
    } finally {
      client?.close();
      await prepared?.release();
    }
  }
}
