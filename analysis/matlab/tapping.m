function results = tapping(path)
% =============================================================================
%  TAPPING  -  REPORT ON A FINGER TAPPING TEST (v0.9)
% =============================================================================
%  HOW TO USE IT
%      results = tapping('~/Downloads/fingertip_Alex_20261221_101500');
%      results = tapping('../example_tests/fingertip_tapping_example');
%
%  Prints, for each hand, the same numbers as analysis/python/tapping.py:
%      results.right.rate                 taps per second
%      results.right.amplitude_mm         size of the taps, mm
%      results.right.amplitude_change_pct last third of taps vs the first third
%      ... (see the Python file for every number and what it means)
%  results.rows is the same list as the Python results CSV.
%  Camera estimates, for comparing over time. Not a diagnosis.
% =============================================================================

  if isstruct(path), session = path; else, session = load_session(path); end
  windows = task_windows(session);
  tasks = {'tap_right', 'tap_left'}; hands = {'right', 'left'};
  guided = isfield(windows, 'tap_right') || isfield(windows, 'tap_left');
  keys = {'taps', 'rate', 'mean_interval_ms', 'interval_cv_pct', 'amplitude_mm', 'amplitude', ...
          'amplitude_cv_pct', 'opening_speed_mm_s', 'amplitude_change_pct', 'amplitude_trend_pct_per_10_taps', 'hesitations'};
  results = struct(); results.rows = {};
  fprintf('%s\nFinger tapping test\n\n', session.title);
  for k = 1:2
    hand = hands{k}; task = tasks{k};
    if guided && ~isfield(windows, task), continue; end
    if guided
      keep = in_windows(session.t, windows.(task));
      task_name = strrep(task, '_', '-');
    else
      keep = true(size(session.t));
      task_name = 'whole recording';
    end
    keep = keep & session.data(:, session.col.([hand '_present'])) == 1;
    if sum(keep) < 10, continue; end
    [gap, palm_mm] = tap_gap(session, hand);
    gap(~keep) = NaN;
    taps = find_taps(session.t, gap);
    times = taps.time; sizes = taps.amplitude; n = numel(times);
    intervals = diff(times);
    r = struct();
    r.taps = n;
    if n >= 2 && times(end) > times(1), r.rate = (n - 1) / (times(end) - times(1)); else, r.rate = NaN; end
    if isempty(intervals), r.mean_interval_ms = NaN; else, r.mean_interval_ms = mean(intervals) * 1000; end
    r.interval_cv_pct = variation(intervals) * 100;
    if n, r.amplitude = mean(sizes); else, r.amplitude = NaN; end
    r.amplitude_mm = r.amplitude * palm_mm;
    r.amplitude_cv_pct = variation(sizes) * 100;
    if numel(intervals) >= 3
      r.hesitations = sum(intervals > 2 * median(intervals));
    else
      r.hesitations = 0;
    end
    third = max(1, floor(n / 3));
    if n >= 6
      r.amplitude_change_pct = (mean(sizes(end - third + 1:end)) / mean(sizes(1:third)) - 1) * 100;
      r.amplitude_trend_pct_per_10_taps = linear_slope((0:n - 1).', sizes) * 10 / mean(sizes) * 100;
    else
      r.amplitude_change_pct = NaN;
      r.amplitude_trend_pct_per_10_taps = NaN;
    end
    speed = gradient_np(gap, session.t) * palm_mm;
    peaks = [];
    for m = 1:numel(taps.frame) - 1
      cycle = speed(taps.frame(m):taps.frame(m + 1) - 1);
      cycle = cycle(isfinite(cycle));
      if ~isempty(cycle), peaks(end + 1) = max(cycle); end %#ok<AGROW>
    end
    if isempty(peaks), r.opening_speed_mm_s = NaN; else, r.opening_speed_mm_s = mean(peaks); end
    r.times = times; r.sizes = sizes; r.task = task_name;
    results.(hand) = r;
    fprintf('%-5s  %3d taps  %5.2f per s  size %5.1f mm (%4.2f palm)  rhythm variation %4.1f%%  size change %+5.1f%%  hesitations %d\n', ...
      hand, n, r.rate, r.amplitude_mm, r.amplitude, r.interval_cv_pct, r.amplitude_change_pct, r.hesitations);
    for q = 1:numel(keys)
      results.rows(end + 1, :) = {hand, task_name, keys{q}, r.(keys{q})};
    end
  end
  fprintf('\nEstimates from one camera, for comparing over time. Not a diagnosis.\n');
end
