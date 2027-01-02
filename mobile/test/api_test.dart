import 'package:flutter_test/flutter_test.dart';
import 'package:almukhbity_tv/api.dart';
import 'package:almukhbity_tv/video_prepare.dart';

void main() {
  test('200 MB file cap respects remaining shared storage and previous server config', () {
    expect(
      videoUploadBudget({
        'chunkUpload': true,
        'maxUploadBytes': 200000000,
        'storageRemainingBytes': 256 * 1048576,
      }),
      200000000,
    );
    expect(
      videoUploadBudget({
        'chunkUpload': true,
        'maxUploadBytes': 200000000,
        'storageRemainingBytes': 10000000,
      }),
      10000000,
    );
    expect(
      videoUploadBudget({
        'chunkUpload': true,
        'maxUploadMb': 4,
        'storageRemainingBytes': 256 * 1048576,
      }),
      200000000,
    );
    expect(
      videoUploadBudget({'chunkUpload': true, 'storageRemainingBytes': 0}),
      0,
    );
  });
  test('Native optimized upload budget depends on duration',(){
    expect(optimizedVideoBudget(const Duration(seconds:3),200000000),1048576);
    expect(optimizedVideoBudget(const Duration(minutes:1),2000000),2000000);
    expect(optimizedVideoBudget(const Duration(minutes:1),200000000),inInclusiveRange(12665536,12665537));
  });
  test('Only a root HTTPS origin is accepted', () {
    expect(
      Api.validateBase('https://example.com/').origin,
      'https://example.com',
    );
    for (final s in [
      'http://example.com',
      'https://user:password@example.com',
      'https://example.com/api',
      'https://example.com/?token=secret',
      'ftp://example.com',
    ]) {
      expect(() => Api.validateBase(s), throwsException);
    }
  });
}
