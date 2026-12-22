function [peak_hz, peak_size] = strongest_rhythm(frequencies, amplitudes, lowest_hz)
% =============================================================================
%  STRONGEST_RHYTHM  -  THE TALLEST PEAK OF A SPECTRUM
% =============================================================================
%  HOW TO USE IT
%      [f, a] = movement_spectrum(session, 'right', 'index_tip');
%      [hz, size_of_it] = strongest_rhythm(f, a);
%
%  WHAT IT DOES
%    Returns the frequency and the height of the tallest PEAK at or above
%    lowest_hz (default 0.5 Hz; slower movement counts as drifting).
%
%    A peak is a point that is higher than both of its neighbours. That rule
%    keeps the falling slope of a slow drift from being mistaken for a rhythm.
%
%    Both outputs are NaN when there is no peak.
% =============================================================================

  if nargin < 3
    lowest_hz = 0.5;
  end
  peak_hz = NaN;
  peak_size = NaN;

  f = frequencies(:);
  a = amplitudes(:);
  n = numel(a);
  if n < 3
    return;
  end

  is_peak = false(n, 1);
  is_peak(2:n - 1) = a(2:n - 1) > a(1:n - 2) & a(2:n - 1) >= a(3:n);
  is_peak = is_peak & f >= lowest_hz;
  if ~any(is_peak)
    return;
  end

  candidates = a;
  candidates(~is_peak) = -Inf; % only peaks can win
  [peak_size, best] = max(candidates);
  peak_hz = f(best);
end
