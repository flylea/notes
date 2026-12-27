class CounterState {
  const CounterState({this.count = 0, this.loading = false});

  final int count;
  final bool loading;

  CounterState copyWith({int? count, bool? loading}) => CounterState(
    count: count ?? this.count,
    loading: loading ?? this.loading,
  );
}

CounterState increment(CounterState state) =>
    state.copyWith(count: state.count + 1);

CounterState startLoading(CounterState state) => state.copyWith(loading: true);

CounterState finishLoading(CounterState state, {required bool ok}) =>
    state.copyWith(loading: false, count: ok ? state.count + 1 : state.count);

String renderLabel(CounterState state) =>
    state.loading ? '加载中' : '点击次数：${state.count}';

void main() {
  var state = const CounterState();

  state = startLoading(state);
  print(renderLabel(state));

  state = finishLoading(state, ok: true);
  print(renderLabel(state));

  final incremented = increment(state);
  print(renderLabel(incremented));
  print(renderLabel(state));
}
