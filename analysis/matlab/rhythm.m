function results = rhythm(path)
% =============================================================================
%  RHYTHM  -  REPORT ON A RHYTHM TEST (v0.9)
% =============================================================================
%  HOW TO USE IT
%      results = rhythm('~/Downloads/fingertip_Alex_20261221_101500');
%      results = rhythm('../example_tests/fingertip_rhythm_example');
%
%  Tap with the metronome ("sync"), then keep the tempo alone ("continue").
%  The same numbers as analysis/python/rhythm.py:
%      results.mean_asynchrony_ms     taps vs clicks (negative = early)
%      results.asynchrony_sd_ms       how much that varies
%      results.continue_tempo_bpm     your own tempo afterwards
%      results.tempo_error_pct        + = rushing, - = dragging
%      results.continue_interval_cv_pct  evenness (variation of the gaps)
%      results.drift_pct              + = slowing down over the phase
%  results.rows is the same list as the Python results CSV.
% =============================================================================

  SKIP_FIRST_BEATS = 3; ITI_LOW = 0.5; ITI_HIGH = 1.8;
  if isstruct(path), session = path; else, session = load_session(path); end
  windows = task_windows(session);
  events = session_events(session);
  beats = [];
  for k = 1:numel(events)
    if isfield(events{k}, 'type') && strcmp(events{k}.type, 'beat')
      beats(end + 1, 1) = events{k}.t_ms / 1000; %#ok<AGROW>
    end
  end
  beats = sort(beats);
  results = struct(); results.rows = {};
  fprintf('%s\nRhythm test: tap with the click, then keep the beat alone\n\n', session.title);
  if numel(beats) < 4 || ~isfield(windows, 'sync')
    fprintf('No beats or no sync task found. Was this a rhythm test recording?\n');
    return;
  end
  bpm = NaN;
  if isfield(session.meta, 'measurement') && isfield(session.meta.measurement, 'result') && isfield(session.meta.measurement.result, 'tempoBpm')
    bpm = double(session.meta.measurement.result.tempoBpm);
  end
  if ~isfinite(bpm) || bpm <= 0, bpm = 60 / median(diff(beats)); end
  period = 60 / bpm;
  spans = windows.sync;
  cont_spans = zeros(0, 2);
  if isfield(windows, 'continue'), cont_spans = windows.continue; end
  keep = in_windows(session.t, [spans; cont_spans]);

  % The tapping hand = the one with more taps (without any taps: the one seen more).
  best = [-1, -1];
  for hand = {'left', 'right'}
    gap = tap_gap(session, hand{1});
    gap(~keep) = NaN;
    found = find_taps(session.t, gap);
    seen = sum(keep & session.data(:, session.col.([hand{1} '_present'])) == 1);
    if numel(found.time) > best(1) || (numel(found.time) == best(1) && seen > best(2))
      best = [numel(found.time), seen]; tapping_hand = hand{1}; taps = found.contact;
    end
  end

  counted_from = beats(min(SKIP_FIRST_BEATS + 1, numel(beats))) - period / 2;
  last_beat = beats(end);
  sync_taps = taps(taps >= counted_from & taps <= last_beat + period / 2);
  asynchrony = zeros(size(sync_taps));
  for k = 1:numel(sync_taps)
    [~, nearest] = min(abs(sync_taps(k) - beats));
    asynchrony(k) = (sync_taps(k) - beats(nearest)) * 1000;
  end
  asynchrony = asynchrony(abs(asynchrony) <= period * 500);

  if isempty(cont_spans), cont_end = session.t(end); else, cont_end = max(cont_spans(:, 2)); end
  cont_taps = taps(taps > last_beat + period / 2 & taps <= cont_end);
  iti = diff(cont_taps);
  valid = iti > ITI_LOW * period & iti < ITI_HIGH * period;
  iti_ok = iti(valid);
  iti_time = cont_taps(2:end); iti_time = iti_time(valid);
  if isempty(iti_ok), mean_iti = NaN; else, mean_iti = mean(iti_ok); end
  if numel(cont_taps) > 1, phase_seconds = cont_taps(end) - cont_taps(1); else, phase_seconds = NaN; end
  if numel(iti_ok) >= 3, drift = linear_slope(iti_time, iti_ok) * phase_seconds / mean_iti * 100; else, drift = NaN; end

  r = struct();
  r.hand = tapping_hand;
  r.tempo_bpm = bpm;
  r.period_ms = period * 1000;
  r.beats = numel(beats);
  r.sync_seconds = sum(spans(:, 2) - spans(:, 1));
  r.sync_taps = numel(sync_taps);
  if isempty(asynchrony), r.mean_asynchrony_ms = NaN; else, r.mean_asynchrony_ms = mean(asynchrony); end
  if numel(asynchrony) > 2, r.asynchrony_sd_ms = std(asynchrony); else, r.asynchrony_sd_ms = NaN; end
  r.continue_taps = numel(cont_taps);
  r.continue_mean_interval_ms = mean_iti * 1000;
  r.continue_tempo_bpm = 60 / mean_iti;
  r.tempo_error_pct = (period / mean_iti - 1) * 100;
  r.continue_interval_cv_pct = variation(iti_ok) * 100;
  r.drift_pct = drift;
  r.missed_or_extra_taps = sum(~valid);
  results = r; results.rows = {};
  keys = {'tempo_bpm', 'sync_seconds', 'sync_taps', 'mean_asynchrony_ms', 'asynchrony_sd_ms', 'continue_taps', ...
          'continue_tempo_bpm', 'tempo_error_pct', 'continue_interval_cv_pct', 'drift_pct', 'missed_or_extra_taps'};
  for q = 1:numel(keys)
    results.rows(end + 1, :) = {r.hand, 'rhythm', keys{q}, r.(keys{q})};
  end
  fprintf('Tapping hand: %s\n', r.hand);
  fprintf('  Metronome %g BPM, %.1f s with the click, %d taps counted\n', bpm, r.sync_seconds, r.sync_taps);
  fprintf('  Timing to the click: average %+.0f ms, spread %.0f ms\n', r.mean_asynchrony_ms, r.asynchrony_sd_ms);
  fprintf('  On your own: %d taps, %.1f BPM (%+.1f%%), evenness %.1f%%, drift %+.1f%%\n', ...
    r.continue_taps, r.continue_tempo_bpm, r.tempo_error_pct, r.continue_interval_cv_pct, r.drift_pct);
  if isempty(taps)
    fprintf('\nNo taps were found. Keep your palm facing the camera, with thumb and index finger\nin the picture, and open the fingers clearly between taps.\n');
  end
  fprintf('\nTaps are found from camera frames: compare sessions made the same way. Not a diagnosis.\n');
end
