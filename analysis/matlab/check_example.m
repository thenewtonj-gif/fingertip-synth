function ok = check_example()
% =============================================================================
%  CHECK_EXAMPLE  -  DOES THIS CODE GET THE RIGHT ANSWERS?
% =============================================================================
%  WHY THIS FILE EXISTS
%    Before trusting an analysis on real hands, try it on data where you
%    already know the right answer. The folder analysis/example_session holds
%    a MADE-UP recording (written by analysis/python/make_example_session.py)
%    in which
%
%      - the RIGHT index fingertip shakes 5.0 times a second, 0.004 of the
%        picture height to either side (a pretend tremor)
%      - the LEFT thumb and index finger tap together 2.0 times a second
%
%    The true values are stored in its info file, under addOns -> simulation.
%    This function loads the recording, measures both, and compares.
%
%  HOW TO USE IT
%      check_example
%
%    It prints what was made and what was found, and returns true when they
%    agree.
% =============================================================================

  here = fileparts(mfilename('fullpath'));
  session = load_session(fullfile(here, '..', 'example_session', 'fingertip_20260101_120000'));
  truth = session.meta.addOns.simulation;

  % ----- the shake of the right index fingertip ----------------------------------
  [f, a] = movement_spectrum(session, 'right', 'index_tip', 30);
  [found_hz, found_size] = strongest_rhythm(f, a);

  % ----- the taps of the left hand -------------------------------------------------
  thumb = get_position(session, 'left', 'thumb_tip');
  index = get_position(session, 'left', 'index_tip');
  wrist = get_position(session, 'left', 'wrist');
  knuckle = get_position(session, 'left', 'middle_mcp');
  hand_size = hypot(knuckle(:, 1) - wrist(:, 1), knuckle(:, 2) - wrist(:, 2)); % wrist to middle knuckle: our ruler
  gap = hypot(thumb(:, 1) - index(:, 1), thumb(:, 2) - index(:, 2)) ./ hand_size; % distance between the tips, in hand sizes

  % A tap = the gap falls below 0.25 hand sizes after having been above 0.45.
  tap_times = [];
  touching = false;
  for k = 1:numel(gap)
    if isnan(gap(k))
      continue; % hand not in view
    end
    if ~touching && gap(k) < 0.25
      touching = true;
      tap_times(end + 1) = session.t(k); %#ok<AGROW>
    elseif touching && gap(k) > 0.45
      touching = false;
    end
  end
  % The typical time from one tap to the next. Using the MEDIAN (the middle
  % value) means one missed tap during a dropout does not spoil the answer.
  tap_rate = 1 / median(diff(tap_times));

  % ----- compare ---------------------------------------------------------------------
  fprintf('Right index shake:   made %.2f Hz, size %.4f   found %.2f Hz, size %.4f\n', ...
    truth.rightIndexTremorHz, truth.rightIndexTremorSizePictureHeights, found_hz, found_size);
  fprintf('Left taps:           made %.2f per second            found %.2f per second (%d taps)\n', ...
    truth.leftTapsPerSecond, tap_rate, numel(tap_times));

  ok = abs(found_hz - truth.rightIndexTremorHz) < 0.15 ...
    && abs(found_size - truth.rightIndexTremorSizePictureHeights) < 0.3 * truth.rightIndexTremorSizePictureHeights ...
    && abs(tap_rate - truth.leftTapsPerSecond) < 0.1;
  if ok
    fprintf('RESULT: the analysis recovers the made-up values.\n');
  else
    fprintf('RESULT: MISMATCH. Something is wrong in the loader or the analysis.\n');
  end
end
