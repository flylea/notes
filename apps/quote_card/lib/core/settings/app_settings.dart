import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AppSettings extends ChangeNotifier {
  static const _themeKey = 'theme_mode_v1';
  static const _textScaleKey = 'text_scale_v1';

  SharedPreferences? _preferences;
  ThemeMode _themeMode = ThemeMode.system;
  double _textScale = 1;
  bool _disposed = false;

  ThemeMode get themeMode => _themeMode;
  double get textScale => _textScale;
  SharedPreferences? get preferences => _preferences;

  Future<void> init() async {
    try {
      _preferences = await SharedPreferences.getInstance();
      final stored = _preferences?.getString(_themeKey);
      _themeMode = switch (stored) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => ThemeMode.system,
      };
      _textScale = _preferences?.getDouble(_textScaleKey) ?? 1;
      _notify();
    } on Object {
      _themeMode = ThemeMode.system;
      _textScale = 1;
    }
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    if (_themeMode == mode) {
      return;
    }
    _themeMode = mode;
    _notify();
    await _preferences?.setString(_themeKey, mode.name);
  }

  Future<void> setTextScale(double value) async {
    if (_textScale == value) {
      return;
    }
    _textScale = value;
    _notify();
    await _preferences?.setDouble(_textScaleKey, value);
  }

  Future<void> toggle() async {
    final next = switch (_themeMode) {
      ThemeMode.system => ThemeMode.light,
      ThemeMode.light => ThemeMode.dark,
      ThemeMode.dark => ThemeMode.system,
    };
    await setThemeMode(next);
  }

  void _notify() {
    if (!_disposed) {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
