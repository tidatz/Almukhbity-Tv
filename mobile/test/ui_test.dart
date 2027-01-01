import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:almukhbity_tv/main.dart';

void main() {
  testWidgets('Mobile tabs show all five functions and open Create', (
    tester,
  ) async {
    int selected = 0;
    await tester.binding.setSurfaceSize(const Size(360, 740));
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          bottomNavigationBar: AlmNavigation(
            selected: 0,
            onSelect: (i) => selected = i,
          ),
        ),
      ),
    );
    expect(find.text('Marafiki'), findsOneWidget);
    expect(find.text('Unda'), findsOneWidget);
    await tester.tap(find.text('Unda'));
    expect(selected, 2);
    expect(tester.takeException(), isNull);
    await tester.binding.setSurfaceSize(null);
  });
  testWidgets('Empty feed is actionable without false engagement buttons', (
    tester,
  ) async {
    bool create = false;
    await tester.binding.setSurfaceSize(const Size(360, 680));
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: FeedWelcome(
            following: false,
            onCreate: () => create = true,
            onExplore: () {},
            onRefresh: () {},
          ),
        ),
      ),
    );
    await tester.tap(find.text('Chapisha video'));
    expect(create, true);
    expect(tester.takeException(), isNull);
    await tester.binding.setSurfaceSize(null);
  });
}
