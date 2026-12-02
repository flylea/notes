import 'package:quote_cli/cart.dart';
import 'package:test/test.dart';

void main() {
  late Cart cart;

  setUp(() {
    cart = Cart();
  });

  test('空购物车总价为 0', () {
    expect(cart.total, 0);
  });

  test('总价等于所有商品之和', () {
    cart.add(const Item('书', 30));
    cart.add(const Item('笔', 5));
    expect(cart.items, hasLength(2));
    expect(cart.total, 35);
  });
}
