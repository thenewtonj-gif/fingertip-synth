function s = linear_slope(x, y)
% LINEAR_SLOPE  Least-squares slope of y against x (NaN with fewer than 3 points) (v0.9).
  x = x(:); y = y(:);
  if numel(x) < 3
    s = NaN;
    return;
  end
  xm = x - mean(x);
  denominator = sum(xm .* xm);
  if denominator > 0
    s = sum(xm .* (y - mean(y))) / denominator;
  else
    s = NaN;
  end
end
