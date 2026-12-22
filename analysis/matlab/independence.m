function results = independence(path)
% =============================================================================
%  INDEPENDENCE  -  REPORT ON A FINGER INDEPENDENCE TEST (v0.9)
% =============================================================================
%  HOW TO USE IT
%      results = independence('~/Downloads/fingertip_Alex_20261221_101500');
%      results = independence('../example_tests/fingertip_independence_example');
%
%  For each hand and each instructed finger (the move-index ... move-pinky
%  tasks): how far every finger moved (range of its total bend, 95th minus
%  5th percentile, degrees), and
%      independence = 1 - mean(movement of the other three) / movement of the moved finger
%  1.0 = only that finger moved. The same numbers as analysis/python/independence.py:
%      results.right.ring.independence
%      results.right.ring.ranges        [index middle ring pinky], degrees
%  results.rows is the same list as the Python results CSV.
% =============================================================================

  MIN_FRAMES = 10; MIN_MOVEMENT_DEG = 10;
  if isstruct(path), session = path; else, session = load_session(path); end
  windows = task_windows(session);
  fingers = {'index', 'middle', 'ring', 'pinky'};
  results = struct(); results.rows = {};
  fprintf('%s\nFinger independence test\n\n', session.title);
  for hand = {'left', 'right'}
    h = hand{1};
    present = session.data(:, session.col.([h '_present'])) == 1;
    if sum(present) < MIN_FRAMES, continue; end
    A = hand_angles(session, h);
    for m = 1:4
      moved = fingers{m};
      task = ['move_' moved];
      if ~isfield(windows, task), continue; end
      keep = in_windows(session.t, windows.(task)) & present;
      ranges = nan(1, 4);
      for f = 1:4
        total = A.([fingers{f} '_mcp']) + A.([fingers{f} '_pip']) + A.([fingers{f} '_dip']);
        values = total(keep);
        values = values(isfinite(values));
        if numel(values) >= MIN_FRAMES
          ranges(f) = percentile_np(values, 95) - percentile_np(values, 5);
        end
      end
      if isfinite(ranges(m)) && ranges(m) > MIN_MOVEMENT_DEG
        score = min(1, max(0, 1 - mean(ranges([1:m - 1, m + 1:4])) / ranges(m)));
      else
        score = NaN;
      end
      results.(h).(moved) = struct('ranges', ranges, 'independence', score);
      task_name = ['move-' moved];
      results.rows(end + 1, :) = {h, task_name, 'independence', score};
      for f = 1:4
        results.rows(end + 1, :) = {h, task_name, ['range_' fingers{f}], ranges(f)};
      end
    end
  end
  fprintf('Independence (1.0 = only that finger moved)\n%-10s%8s%8s\n', '', 'Left', 'Right');
  for m = 1:4
    v = [NaN NaN];
    sides = {'left', 'right'};
    for s = 1:2
      if isfield(results, sides{s}) && isfield(results.(sides{s}), fingers{m})
        v(s) = results.(sides{s}).(fingers{m}).independence;
      end
    end
    fprintf('%-10s%8.2f%8.2f\n', fingers{m}, v(1), v(2));
  end
  fprintf('\nEstimates from one camera, for comparing over time. Not a diagnosis.\n');
end
