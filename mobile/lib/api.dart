import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_compress/flutter_compress.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:video_player/video_player.dart';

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
    final size = await photo.length();
    if (size <= 0 || size > 512 * 1024)
      throw Exception(
        t(
          'Picha ni kubwa sana. Chagua picha nyingine.',
          'Picture is too large. Choose a smaller photo.',
        ),
      );
    final req = http.Request('PUT', uri('/api/me/avatar'))
      ..followRedirects = false;
    req.headers.addAll(headers);
    req.headers['Content-Type'] = 'application/octet-stream';
    req.bodyBytes = await photo.readAsBytes();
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

  Future<Data> upload(
    XFile original,
    Data metadata,
    ValueChanged<double> progress, {
    ValueChanged<String>? onStage,
    bool forceConversion = false,
  }) async {
    var file = original;
    final config = await request('/config');
    final chunked = config['chunkUpload'] == true;
    final max = chunked
        ? (config['storageRemainingBytes'] as num? ?? 0).toInt()
        : ((config['provider'] == 'stream'
                      ? 190
                      : (config['maxUploadMb'] as num? ?? 25)) *
                  1024 *
                  1024)
              .toInt();
    var size = await file.length();
    String? compressedPath;
    Data? intent;
    http.Client? client;
    if (size <= 0)
      throw Exception(t('Chagua video kwanza.', 'Select a video first.'));
    if (max <= 0)
      throw Exception(t('Hifadhi ya video imejaa.', 'Video storage is full.'));
    try {
      // Transcode on the device, with H.264 and audio preserved; do not upload the source to a third party.
      final header = BytesBuilder();
      await for (final bytes in file.openRead(0, size < 16 ? size : 16)) {
        header.add(bytes);
      }
      final h = header.takeBytes();
      final mp4 =
          h.length > 12 && String.fromCharCodes(h.sublist(4, 8)) == 'ftyp';
      final webm =
          h.length > 4 &&
          h[0] == 0x1a &&
          h[1] == 0x45 &&
          h[2] == 0xdf &&
          h[3] == 0xa3;
      bool avc = false;
      if (mp4) {
        final sample = 2 * 1048576;
        final probe = BytesBuilder();
        await for (final bytes in file.openRead(
          0,
          size < sample ? size : sample,
        )) {
          probe.add(bytes);
        }
        if (size > sample) {
          await for (final bytes in file.openRead(size - sample, size)) {
            probe.add(bytes);
          }
        }
        final marker = latin1.decode(probe.takeBytes());
        avc = marker.contains('avc1') || marker.contains('avc3');
      }
      if (forceConversion ||
          (mp4 && !avc) ||
          (!mp4 && !webm) ||
          file.name.toLowerCase().endsWith('.mov') ||
          size > max) {
        onStage?.call(t('Inabadilisha video…', 'Converting video…'));
        final target = (max * 0.8 / 1048576).floor().clamp(1, 200).toInt();
        final result = await FlutterCompress.instance.compress(
          file.path,
          VideoCompressConfig(
            targetSizeMB: target,
            codec: VideoCodec.h264,
            maxWidth: 1280,
            maxHeight: 1280,
            container: VideoContainer.mp4,
            keepOriginalIfLarger: false,
          ),
          onProgress: (p) => progress(p.progress),
        );
        compressedPath = result.outputPath;
        file = XFile(compressedPath);
        size = await file.length();
      }
      if (size <= 0 || size > max)
        throw Exception(
          t(
            'Nafasi ya hifadhi haitoshi hata baada ya kubana video.',
            'Not enough storage even after compression.',
          ),
        );
      // Reject audio-only or unreadable output before creating a server video record.
      onStage?.call(t('Inahakiki video…', 'Checking video…'));
      final checker = VideoPlayerController.file(File(file.path));
      try {
        await checker.initialize().timeout(const Duration(seconds: 20));
        if (checker.value.size.width <= 0 ||
            checker.value.size.height <= 0 ||
            checker.value.duration.inMilliseconds <= 0) {
          throw Exception(
            t(
              'Faili halina picha ya video inayoweza kuchezwa. Chagua video nyingine.',
              'This file has no playable video image. Choose a different video.',
            ),
          );
        }
      } finally {
        await checker.dispose();
      }
      onStage?.call(t('Inapakia video…', 'Uploading video…'));
      progress(0);
      intent = await request(
        '/videos',
        method: 'POST',
        body: {...metadata, if (chunked) 'size': size},
      );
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
      if (compressedPath != null && compressedPath != original.path) {
        try {
          await FlutterCompress.instance.releaseOutput(compressedPath);
        } catch (_) {}
      }
    }
  }
}
