mixin Jumpable {
  void jump() => print('跳跃');
}

mixin Runnable {
  void run() => print('奔跑');
}

abstract class Animal {
  void breathe() => print('呼吸');
}

class Athlete extends Animal
    with Jumpable, Runnable
    implements Comparable<Athlete> {
  Athlete(this.name, this.score);

  final String name;
  final int score;

  @override
  int compareTo(Athlete other) => score.compareTo(other.score);

  void showSkills() {
    breathe();
    run();
    jump();
  }
}

void main() {
  final first = Athlete('选手 A', 95);
  final second = Athlete('选手 B', 88);

  first.showSkills();
  print(first.compareTo(second) > 0 ? 'A 胜' : 'B 胜');
}
