function [frequencies, amplitudes] = movement_spectrum(session, hand, landmark, rate_hz)
% =============================================================================
%  MOVEMENT_SPECTRUM  -  THE RHYTHMS IN ONE POINT'S MOVEMENT
% =============================================================================
%  HOW TO USE IT
%      [f, a] = movement_spectrum(session, 'right', 'index_tip');
%      plot(f, a)
%
%  WHAT IT DOES
%    Takes the sideways and the up-down movement of one point, puts both on an
%    even time grid, finds the longest stretch without holes, and returns the
%    spectrum of the two directions combined.
%
%  INPUTS
%    session, hand, landmark   as for get_position
%    rate_hz   samples per second of the even grid. Default: the recording's
%              own frame rate, rounded.
%
%  OUTPUTS
%    frequencies   in Hz
%    amplitudes    in picture heights
%    Both are EMPTY ([]) when there is too little unbroken data: less than
%    two seconds or fewer than 16 samples.
% =============================================================================

  if nargin < 4
    rate_hz = max(1, round(session.frame_rate));
  end
  frequencies = [];
  amplitudes = [];
  t = session.t;
  if numel(t) < 2
    return;
  end

  xy = get_position(session, hand, landmark);

  % Short holes (a few missed frames) are bridged with a straight line; longer
  % ones stay holes. "A few frames" is measured in the recording's own frame
  % spacing, so slow recordings are treated fairly too.
  typical_gap = median(diff(t));
  max_gap = max(0.25, 3 * typical_gap);
  [~, x_even] = resample_even(t, xy(:, 1), rate_hz, max_gap);
  [~, y_even] = resample_even(t, xy(:, 2), rate_hz, max_gap);

  % The longest stretch in which both directions are known.
  [first, last] = longest_run(~isnan(x_even + y_even));
  count = last - first + 1;
  if count < 2 * rate_hz || count < 16
    return;
  end

  [frequencies, amp_x] = amplitude_spectrum(x_even(first:last), rate_hz);
  [~, amp_y] = amplitude_spectrum(y_even(first:last), rate_hz);
  amplitudes = hypot(amp_x, amp_y); % both directions together
end


function [first, last] = longest_run(flags)
% The first and last position of the longest unbroken run of true values.
% If nothing is true: first = 1, last = 0 (a run of length zero).
  flags = flags(:).';
  steps = diff([false, flags, false]); % +1 where a run starts, -1 just after it ends
  starts = find(steps == 1);
  ends = find(steps == -1) - 1;
  if isempty(starts)
    first = 1;
    last = 0;
    return;
  end
  [~, best] = max(ends - starts);
  first = starts(best);
  last = ends(best);
end
