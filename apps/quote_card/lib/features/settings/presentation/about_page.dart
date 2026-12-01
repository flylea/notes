import 'package:material_ui/material_ui.dart';
import 'package:package_info_plus/package_info_plus.dart';

class AboutPage extends StatefulWidget {
  const AboutPage({super.key});

  @override
  State<AboutPage> createState() => _AboutPageState();
}

class _AboutPageState extends State<AboutPage> {
  String _version = '读取中';

  @override
  void initState() {
    super.initState();
    _loadVersion();
  }

  Future<void> _loadVersion() async {
    try {
      final info = await PackageInfo.fromPlatform();
      if (mounted) {
        setState(() => _version = '${info.version}+${info.buildNumber}');
      }
    } on Object {
      if (mounted) {
        setState(() => _version = '未知');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('关于')),
      body: ListView(
        children: [
          const ListTile(
            leading: Icon(Icons.auto_stories_outlined),
            title: Text('名言卡片'),
            subtitle: Text('Flutter 教程项目一'),
          ),
          ListTile(
            leading: const Icon(Icons.tag),
            title: const Text('版本'),
            subtitle: Text(_version),
          ),
          ListTile(
            leading: const Icon(Icons.description_outlined),
            title: const Text('开源许可'),
            subtitle: const Text('查看 Flutter 与依赖包的许可证'),
            onTap: () => showLicensePage(
              context: context,
              applicationName: '名言卡片',
              applicationVersion: _version,
            ),
          ),
        ],
      ),
    );
  }
}
