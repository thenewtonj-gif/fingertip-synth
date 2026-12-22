function keep = in_windows(t, spans)
% IN_WINDOWS  true for the times t that fall inside any [start end) row of spans (v0.9).
  keep = false(size(t));
  for k = 1:size(spans, 1)
    keep = keep | (t >= spans(k, 1) & t < spans(k, 2));
  end
end
