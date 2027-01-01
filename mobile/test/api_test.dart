import 'package:flutter_test/flutter_test.dart';
import 'package:almukhbity_tv/api.dart';
void main(){
 test('Only a root HTTPS origin is accepted',(){
   expect(Api.validateBase('https://example.com/').origin,'https://example.com');
   for(final s in ['http://example.com','https://user:password@example.com','https://example.com/api','https://example.com/?token=secret','ftp://example.com']){
     expect(()=>Api.validateBase(s),throwsException);
   }
 });
}
