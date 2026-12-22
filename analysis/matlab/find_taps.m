function taps = find_taps(t, gap, close_below, open_above)
% =============================================================================
%  FIND_TAPS  -  THUMB-TO-INDEX TAPS IN A GAP SIGNAL (v0.9)
% =============================================================================
%      taps = find_taps(session.t, tap_gap(session, 'right'));
%
%  The same rule as the app (src/measure/taps.ts) and analysis/python/taps.py:
%  the gap must open wider than open_above (0.33 palm lengths), then close
%  below close_below (0.25). A frame without the hand resets the rule.
%
%  taps.time       when the gap closed (the app's tap time), seconds
%  taps.contact    when the gap was smallest during that closing, refined
%                  between frames with a parabola (the moment of touching)
%  taps.amplitude  widest gap since the previous tap, palm lengths
%  taps.frame      row number of the closing frame
% =============================================================================
  if nargin < 3, close_below = 0.25; end
  if nargin < 4, open_above = 0.33; end
  t = t(:); gap = gap(:);
  times = []; contacts = []; sizes = []; frames = [];
  is_open = false;
  widest = 0;
  for i = 1:numel(gap)
    g = gap(i);
    if ~isfinite(g)
      is_open = false; widest = 0;
      continue;
    end
    widest = max(widest, g);
    if ~is_open
      if g > open_above
        is_open = true;
      end
      continue;
    end
    if g >= close_below
      continue;
    end
    times(end + 1, 1) = t(i); %#ok<AGROW>
    sizes(end + 1, 1) = widest; %#ok<AGROW>
    frames(end + 1, 1) = i; %#ok<AGROW>
    contacts(end + 1, 1) = contact_time(t, gap, i, close_below); %#ok<AGROW>
    is_open = false; widest = g;
  end
  taps = struct('time', times, 'contact', contacts, 'amplitude', sizes, 'frame', frames);
end

function tc = contact_time(t, gap, i, close_below)
  j = i;
  while j + 1 <= numel(gap) && isfinite(gap(j + 1)) && gap(j + 1) < close_below
    j = j + 1;
  end
  [~, offset] = min(gap(i:j));
  k = i + offset - 1;
  tc = t(k);
  if k > 1 && k < numel(gap) && isfinite(gap(k - 1)) && isfinite(gap(k + 1))
    a = gap(k - 1); b = gap(k); c = gap(k + 1);
    bend = a - 2 * b + c;
    if bend > 0
      shift = max(-1, min(1, 0.5 * (a - c) / bend));
      if shift > 0
        other = k + 1;
      else
        other = k - 1;
      end
      tc = t(k) + abs(shift) * (t(other) - t(k));
    end
  end
end
