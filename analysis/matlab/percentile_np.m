function p = percentile_np(values, q)
% PERCENTILE_NP  The same as numpy's percentile (linear interpolation), no toolbox needed (v0.9).
  s = sort(values(:));
  if isempty(s)
    p = NaN;
    return;
  end
  position = (numel(s) - 1) * q / 100 + 1;
  below = floor(position);
  above = min(below + 1, numel(s));
  p = s(below) + (position - below) * (s(above) - s(below));
end
