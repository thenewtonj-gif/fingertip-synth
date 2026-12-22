function d = gradient_np(f, x)
% GRADIENT_NP  Slope of f against x, exactly like numpy.gradient(f, x) (v0.9).
%   (MATLAB's own gradient uses a simpler formula when the spacing of x is
%   uneven, so the numbers would differ slightly from the Python reports.)
  f = f(:); x = x(:);
  n = numel(f);
  d = nan(n, 1);
  if n < 2
    return;
  end
  d(1) = (f(2) - f(1)) / (x(2) - x(1));
  d(n) = (f(n) - f(n - 1)) / (x(n) - x(n - 1));
  hs = x(2:n - 1) - x(1:n - 2);
  hd = x(3:n) - x(2:n - 1);
  d(2:n - 1) = (hs .^ 2 .* f(3:n) + (hd .^ 2 - hs .^ 2) .* f(2:n - 1) - hd .^ 2 .* f(1:n - 2)) ./ (hs .* hd .* (hd + hs));
end
