function [t_even, values_even] = resample_even(t, values, rate_hz, max_gap)
% =============================================================================
%  RESAMPLE_EVEN  -  PUT A SIGNAL ON AN EVENLY SPACED TIME GRID
% =============================================================================
%  WHY
%    A camera does not deliver frames at perfectly even intervals, and now and
%    then a frame is missing. A spectrum or a digital filter needs samples
%    that are exactly evenly spaced. This function makes them, by drawing
%    straight lines between the measured samples.
%
%  HOW TO USE IT
%      xy = get_position(session, 'right', 'index_tip');
%      [t_even, x_even] = resample_even(session.t, xy(:, 1), 60);
%
%  INPUTS
%    t         time of every frame, in seconds (session.t)
%    values    one number per frame; NaN where missing
%    rate_hz   samples per second of the new grid
%    max_gap   holes in the data longer than this many seconds stay missing
%              (NaN) instead of being bridged by a straight line. Default 0.25.
%
%  OUTPUTS
%    t_even, values_even   the new time grid and the values on it
% =============================================================================

  if nargin < 4
    max_gap = 0.25;
  end
  t = t(:);
  values = values(:);

  t_even = (t(1):1 / rate_hz:t(end)).';
  values_even = nan(size(t_even));

  known = ~isnan(values);
  if sum(known) < 2
    return; % nothing to draw lines between
  end
  t_known = t(known);
  v_known = values(known);

  % Straight-line interpolation. Outside the measured range the result is NaN.
  values_even = interp1(t_known, v_known, t_even, 'linear');

  % Blank out the stretches that fall into a long hole between two measured
  % samples: find the measured sample before and after each new sample.
  before = floor(interp1(t_known, (1:numel(t_known)).', t_even, 'linear'));
  inside = ~isnan(before);
  after = min(before + 1, numel(t_known));
  in_long_hole = false(size(t_even));
  in_long_hole(inside) = (t_known(after(inside)) - t_known(before(inside))) > max_gap;
  values_even(in_long_hole) = NaN;
end
