function results = tremor(path)
% =============================================================================
%  TREMOR  -  TREMOR AND STEADINESS WHILE PLAYING (v0.9)
% =============================================================================
%  HOW TO USE IT
%      results = tremor('~/Downloads/fingertip_Alex_20261221_101500');
%      results = tremor('../example_tests/fingertip_tremor_example');
%
%  For each hand, at the HAND (middle knuckle) and the FINGERTIP (index tip):
%      results.right.hand.rms_mm        tremor size: RMS of movement faster than 3.5 Hz, mm
%      results.right.hand.peak_hz       main tremor frequency
%      results.right.hand.regularity    share of that movement at one frequency (0..1)
%      results.right.hand.still_rms_mm  tremor while the hand is held still
%      results.right.hand.moving_rms_mm tremor while it moves
%      results.right.hand.windows       [start_s rms_mm] in 10-second windows
%  The same method and numbers as analysis/python/tremor.py (read its header
%  for how it works and its limits: at 30 fps, tremor above ~10 Hz is not
%  reliable, and values under ~0.3 mm are tracker jitter). Not a diagnosis.
%  results.rows is the same list as the Python results CSV.
% =============================================================================

  if isstruct(path), session = path; else, session = load_session(path); end
  rate = round(session.frame_rate);
  results = struct(); results.rows = {};
  results.rate = rate; results.top_hz = 0.95 * rate / 2;
  points = {'hand', 'middle_mcp'; 'fingertip', 'index_tip'};
  keys = {'seconds', 'rms_mm', 'peak_hz', 'regularity', 'still_rms_mm', 'moving_rms_mm', 'still_share'};
  fprintf('%s\nTremor and steadiness while playing\n\nFrame rate %d per second: tremor band 3.5-%.1f Hz.\n', ...
    session.title, rate, results.top_hz);
  for hand = {'left', 'right'}
    h = hand{1};
    present = session.data(:, session.col.([h '_present'])) == 1;
    if sum(present) < 4 * rate
      fprintf('\n%s hand: not enough time in the picture.\n', h);
      continue;
    end
    mm = mm_per_picture_height(session, h);
    fprintf('\n%s hand            hand   fingertip\n', h);
    for p = 1:2
      results.(h).(points{p, 1}) = analyse_point(session, h, points{p, 2}, rate, mm);
    end
    labels = {'seconds analysed', 'tremor size RMS (mm)', 'main frequency (Hz)', 'regularity', ...
              '  while held still (mm)', '  while moving (mm)', 'share of time still'};
    for q = 1:numel(keys)
      fprintf('  %-26s %8.2f %10.2f\n', labels{q}, results.(h).hand.(keys{q}), results.(h).fingertip.(keys{q}));
    end
    for p = 1:2
      for q = 1:numel(keys)
        results.rows(end + 1, :) = {h, points{p, 1}, keys{q}, results.(h).(points{p, 1}).(keys{q})};
      end
    end
    w = results.(h).hand.windows;
    for k = 1:size(w, 1)
      results.rows(end + 1, :) = {h, sprintf('hand window %.0f s', w(k, 1)), 'rms_mm', w(k, 2)};
    end
  end
  fprintf('\nEstimates from one camera, for comparing over time. Not a diagnosis.\n');
end

% ----- helpers ------------------------------------------------------------------------

function mm = mm_per_picture_height(session, hand)
  wrist = get_landmark(session, hand, 'wrist', 'world');
  knuckle = get_landmark(session, hand, 'middle_mcp', 'world');
  world = sqrt(sum((knuckle - wrist) .^ 2, 2)) * 1000;
  image = sqrt(sum((get_position(session, hand, 'middle_mcp') - get_position(session, hand, 'wrist')) .^ 2, 2));
  ratio = world ./ image;
  ratio = ratio(isfinite(ratio) & image > 0.02);
  if isempty(ratio), mm = NaN; else, mm = median(ratio); end
end

function r = analyse_point(session, hand, landmark, rate, mm)
  LOW_HZ = 3.5; SLOW_HZ = 3.0; SEGMENT_MIN_S = 4; EDGE_S = 1; WINDOW_S = 10; STILL_MM_S = 30; HALF_WIDTH = 0.75;
  xy = get_position(session, hand, landmark);
  [t_even, x] = resample_even(session.t, xy(:, 1), rate);
  [~, y] = resample_even(session.t, xy(:, 2), rate);
  high = 0.95 * rate / 2;
  n_all = numel(t_even);
  tx = nan(n_all, 1); ty = nan(n_all, 1); slow = nan(n_all, 1);
  power_sum = []; windows = 0; freqs = [];
  finite = isfinite(x + y);
  edges = diff([0; finite(:); 0]);
  starts = find(edges == 1); stops = find(edges == -1) - 1;
  for s = 1:numel(starts)
    a = starts(s); b = stops(s);
    if (b - a + 1) < SEGMENT_MIN_S * rate, continue; end
    tx(a:b) = fft_filter(x(a:b), rate, LOW_HZ, high) * mm;
    ty(a:b) = fft_filter(y(a:b), rate, LOW_HZ, high) * mm;
    sx = fft_filter(x(a:b), rate, NaN, SLOW_HZ) * mm;
    sy = fft_filter(y(a:b), rate, NaN, SLOW_HZ) * mm;
    slow(a:b) = hypot(gradient(sx, 1 / rate), gradient(sy, 1 / rate));
    edge = floor(EDGE_S * rate);
    tx(a:a + edge - 1) = NaN; ty(a:a + edge - 1) = NaN; slow(a:a + edge - 1) = NaN;
    tx(b - edge + 1:b) = NaN; ty(b - edge + 1:b) = NaN; slow(b - edge + 1:b) = NaN;
    for signal = {x(a:b), y(a:b)}
      [f, pw, count] = welch(signal{1} * mm, rate);
      if count
        freqs = f;
        if isempty(power_sum), power_sum = pw * count; else, power_sum = power_sum + pw * count; end
        windows = windows + count;
      end
    end
  end
  m2 = tx .^ 2 + ty .^ 2;
  have = isfinite(m2);
  r = struct('seconds', sum(have) / rate, 'rms_mm', NaN, 'peak_hz', NaN, 'regularity', NaN, ...
             'still_rms_mm', NaN, 'moving_rms_mm', NaN, 'still_share', NaN, 'windows', zeros(0, 2));
  if sum(have) < SEGMENT_MIN_S * rate, return; end
  r.rms_mm = sqrt(mean(m2(have)));
  still = have & slow < STILL_MM_S;
  moving = have & slow >= STILL_MM_S;
  r.still_share = sum(still) / sum(have);
  if sum(still) > rate, r.still_rms_mm = sqrt(mean(m2(still))); end
  if sum(moving) > rate, r.moving_rms_mm = sqrt(mean(m2(moving))); end
  band = freqs >= LOW_HZ & freqs <= high;
  pw = power_sum / windows;
  fb = freqs(band); pb = pw(band);
  [~, at] = max(pb);
  r.peak_hz = fb(at);
  near = band & abs(freqs - r.peak_hz) <= HALF_WIDTH;
  r.regularity = sum(pw(near)) / sum(pb);
  step = round(WINDOW_S * rate);
  for i = 1:step:(n_all - step + 1)
    part = m2(i:i + step - 1);
    if mean(isfinite(part)) >= 0.5
      r.windows(end + 1, :) = [t_even(i), sqrt(mean(part(isfinite(part))))];
    end
  end
end

function out = fft_filter(x, rate, low, high)
% Keep frequencies between low and high (NaN = no limit), with the linear
% trend removed and the piece point-mirrored at both ends (as in tremor.py).
  x = x(:);
  n = numel(x);
  k = (0:n - 1).';
  c = polyfit(k, x, 1);
  x = x - (c(1) * k + c(2));
  padded = [2 * x(1) - flipud(x); x; 2 * x(end) - flipud(x)];
  N = numel(padded);
  F = fft(padded);
  f = (0:N - 1).' * rate / N;
  f = min(f, rate - f);
  keep = true(N, 1);
  if isfinite(low), keep = keep & f >= low; end
  if isfinite(high), keep = keep & f <= high; end
  F(~keep) = 0;
  out = real(ifft(F));
  out = out(n + 1:2 * n);
end

function [f, pw, count] = welch(x, rate)
  n = round(4 * rate);
  f = []; pw = []; count = 0;
  x = x(:);
  if numel(x) < n, return; end
  taper = 0.5 - 0.5 * cos(2 * pi * (0:n - 1).' / (n - 1));
  total = zeros(floor(n / 2) + 1, 1);
  for s = 1:floor(n / 2):(numel(x) - n + 1)
    piece = x(s:s + n - 1);
    piece = (piece - mean(piece)) .* taper;
    P = abs(fft(piece)) .^ 2;
    total = total + P(1:floor(n / 2) + 1);
    count = count + 1;
  end
  pw = total / count;
  f = (0:floor(n / 2)).' * rate / n;
end
