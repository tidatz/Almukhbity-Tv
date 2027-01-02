import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:flutter_compress/flutter_compress.dart';
import 'package:image_picker/image_picker.dart';
import 'package:video_player/video_player.dart';

const int maximumVideoBytes = 200000000;
const int webVideoBitrate = 1500000;

// The encoder takes whole megabytes. Keep a 1 MiB floor for very short clips,
// but use duration to constrain long uploads rather than the whole disk budget.
int optimizedVideoBudget(Duration duration, int budget) => math.min(
  budget,
  math.max(1048576, (duration.inMilliseconds / 1000 * webVideoBitrate / 8 * 1.12 + 65536).ceil()),
);
class VideoProbe {
  const VideoProbe(this.duration, this.width, this.height);
  final Duration duration;
  final double width, height;
  bool get compact => math.max(width,height) <= 1280 && math.min(width,height) <= 720;
}

// Use the server's per-file cap as well as the remaining shared allocation.
int videoUploadBudget(Map<String, dynamic> config) {
  final chunked = config['chunkUpload'] == true;
  final configured =
      (config['maxUploadBytes'] as num?)?.toInt() ??
      (chunked
          ? maximumVideoBytes
          : ((config['maxUploadMb'] as num? ?? 25) * 1048576).toInt());
  final available = chunked
      ? (config['storageRemainingBytes'] as num? ?? 0).toInt()
      : config['provider'] == 'stream'
      ? 190000000
      : configured;
  return math.max(
    0,
    math.min(maximumVideoBytes, math.min(configured, available)),
  );
}

class PreparedVideo {
  PreparedVideo(this.file, this.size, this.converted);
  final XFile file;
  final int size;
  final bool converted;
  Future<void> release() async {
    if (converted) {
      try {
        await FlutterCompress.instance.releaseOutput(file.path);
      } catch (_) {}
    }
  }
}

typedef Translate = String Function(String sw, String en);

Future<VideoProbe?> _playable(XFile file) async {
  final checker = VideoPlayerController.file(File(file.path));
  try {
    await checker.initialize().timeout(const Duration(seconds: 20));
    final v = checker.value;
    if (v.size.width <= 0 ||
        v.size.height <= 0 ||
        v.duration.inMilliseconds <= 0)
      return null;
    return VideoProbe(v.duration,v.size.width,v.size.height);
  } catch (_) {
    return null;
  } finally {
    await checker.dispose();
  }
}

Future<String?> _format(XFile file, int size) async {
  final probe = BytesBuilder(copy: false);
  final sample = math.min(size, 2 * 1048576);
  await for (final bytes in file.openRead(0, sample)) {
    probe.add(bytes);
  }
  final h = probe.takeBytes();
  final mp4 = h.length > 12 && String.fromCharCodes(h.sublist(4, 8)) == 'ftyp';
  final webm =
      h.length > 4 &&
      h[0] == 0x1a &&
      h[1] == 0x45 &&
      h[2] == 0xdf &&
      h[3] == 0xa3;
  if (webm) return 'webm';
  if (!mp4 || file.name.toLowerCase().endsWith('.mov')) return null;
  var marker = latin1.decode(h);
  if (size > sample) {
    final tail = BytesBuilder(copy: false);
    await for (final bytes in file.openRead(size - sample, size)) {
      tail.add(bytes);
    }
    marker += latin1.decode(tail.takeBytes());
  }
  if (!RegExp('avc1|avc3').hasMatch(marker) ||
      RegExp('hvc1|hev1|av01|vp09').hasMatch(marker))
    return null;
  return 'mp4';
}

Future<bool> _fastStart(XFile file,int size) async {
  final collector=BytesBuilder(copy:false);
  await for(final part in file.openRead(0,math.min(size,2*1048576))){collector.add(part);}
  final bytes=collector.takeBytes(), data=ByteData.sublistView(bytes);
  for(var offset=0;offset+8<=bytes.length;){
    var boxSize=data.getUint32(offset),header=8;
    final kind=String.fromCharCodes(bytes.sublist(offset+4,offset+8));
    if(boxSize==1){if(offset+16>bytes.length)return false;boxSize=data.getUint64(offset+8);header=16;}
    if(boxSize<header)return false;
    if(kind=='mdat')return false;
    if(kind=='moov')return offset+boxSize<=bytes.length;
    if(offset+boxSize>bytes.length)return false;
    offset+=boxSize;
  }
  return false;
}


Future<PreparedVideo> prepareUploadVideo(
  XFile original,
  int requestedBudget,
  Translate t,
  ValueChanged<double> progress, {
  ValueChanged<String>? onStage,
  bool forceConversion = false,
}) async {
  final budget = math.min(requestedBudget, maximumVideoBytes);
  final size = await original.length();
  if (size <= 0)
    throw Exception(t('Chagua video kwanza.', 'Select a video first.'));
  if (budget <= 0)
    throw Exception(t('Hifadhi ya video imejaa.', 'Video storage is full.'));
  onStage?.call(t('Inahakiki video…', 'Checking video…'));
  final source = await _playable(original);
  final sourceDuration = source?.duration;
  final compactBudget=sourceDuration==null?budget:optimizedVideoBudget(sourceDuration,budget);
  final format = await _format(original, size);
  if (!forceConversion &&
      format != null &&
      size <= compactBudget &&
      source != null && source.compact && (format!='mp4'||await _fastStart(original,size))) {
    return PreparedVideo(original, size, false);
  }
  if (budget < 1048576)
    throw Exception(
      t(
        'Nafasi haitoshi kubana video hii.',
        'Not enough space to compress this video.',
      ),
    );
  Object? lastError;
  // The encoder's target is approximate: retry with a smaller target if needed.
  for (final fraction in [0.80, 0.50]) {
    String? output;
    var keep = false;
    try {
      onStage?.call(t('Inabadilisha video…', 'Converting video…'));
      progress(0);
      final target = math.max(1, (compactBudget * fraction / 1048576).floor());
      final result = await FlutterCompress.instance.compress(
        original.path,
        VideoCompressConfig(
          targetSizeMB: target,
          codec: VideoCodec.h264,
          maxWidth: fraction == 0.80 && (source?.width ?? 0) >= (source?.height ?? 0) ? 1280 : 720,
          maxHeight: fraction == 0.80 && (source?.height ?? 0) >= (source?.width ?? 0) ? 1280 : 720,
          container: VideoContainer.mp4,
          keepOriginalIfLarger: false,
        ),
        onProgress: (p) => progress(p.progress.clamp(0.0, 1.0).toDouble()),
      );
      output = result.outputPath;
      final file = XFile(output);
      final bytes = await file.length();
      if (bytes <= 0 || bytes > compactBudget) {
        lastError = Exception(
          t(
            'Video bado ni kubwa kuliko kikomo.',
            'Video is still larger than the upload limit.',
          ),
        );
        continue;
      }
      onStage?.call(t('Inahakiki video…', 'Checking video…'));
      final encodedDuration = await _playable(file);
      if (encodedDuration == null || !encodedDuration.compact || await _format(file, bytes) != 'mp4') {
        lastError = Exception(
          t(
            'Video iliyobadilishwa haina picha halali ya MP4.',
            'Converted video has no playable H.264 MP4 image.',
          ),
        );
        continue;
      }
      if (sourceDuration != null &&
          (sourceDuration - encodedDuration.duration).inMilliseconds.abs() >
              math.max(1500, sourceDuration.inMilliseconds * .08)) {
        lastError = Exception(
          t(
            'Video iliyobadilishwa haijakamilika.',
            'The converted video is incomplete.',
          ),
        );
        continue;
      }
      keep = true;
      progress(1);
      return PreparedVideo(file, bytes, output != original.path);
    } catch (e) {
      lastError = e;
    } finally {
      if (!keep && output != null && output != original.path) {
        try {
          await FlutterCompress.instance.releaseOutput(output);
        } catch (_) {}
      }
    }
  }
  if (lastError != null)
    debugPrint('Video conversion failed: ${lastError.runtimeType}');
  throw Exception(
    t(
      'Video haikuweza kubadilishwa. Chagua video yenye picha (MP4/H.264) au jaribu tena; faili lako halijafutwa.',
      'Video could not be converted. Choose a video with an image (MP4/H.264) or retry; your file has not been deleted.',
    ),
  );
}
