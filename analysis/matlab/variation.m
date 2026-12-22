function cv = variation(values)
% VARIATION  Coefficient of variation: standard deviation / mean (NaN with fewer than 3 values) (v0.9).
  values = values(:);
  if numel(values) < 3 || mean(values) == 0
    cv = NaN;
  else
    cv = std(values) / mean(values);
  end
end
