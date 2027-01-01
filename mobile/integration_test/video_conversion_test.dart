import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:image_picker/image_picker.dart';
import 'package:almukhbity_tv/video_prepare.dart';

import 'qa_fixture.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Real MOV with visual track converts to playable H264 MP4', (
    tester,
  ) async {
    final dir = await Directory.systemTemp.createTemp('alm-video-qa');
    final original = File('${dir.path}/qa.mov');
    await original.writeAsBytes(base64Decode(fixtureBase64));
    PreparedVideo? prepared;
    try {
      final output = await prepareUploadVideo(
        XFile(original.path),
        2000000,
        (sw, en) => en,
        (_) {},
        forceConversion: true,
      );
      prepared = output;
      expect(output.converted, isTrue);
      expect(output.file.path.toLowerCase(), endsWith('.mp4'));
      expect(output.size, greaterThan(0));
      expect(output.size, lessThanOrEqualTo(2000000));
      expect(await original.exists(), isTrue);
      print('QA native MOV conversion passed: ${output.size} bytes');
    } finally {
      await prepared?.release();
      await dir.delete(recursive: true);
    }
  }, timeout: const Timeout(Duration(minutes: 4)));
}
