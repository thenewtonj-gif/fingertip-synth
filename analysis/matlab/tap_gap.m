function [gap, palm_mm] = tap_gap(session, hand)
% =============================================================================
%  TAP_GAP  -  THUMB TIP TO INDEX TIP, IN PALM LENGTHS (v0.9)
% =============================================================================
%      [gap, palm_mm] = tap_gap(session, 'right');
%
%  gap      one value per frame (NaN without the hand): distance from thumb
%           tip to index tip divided by wrist-to-middle-knuckle, both in the
%           PICTURE (since v0.9.1: the tracker's 3D depth kept touching tips
%           3 to 4 cm apart). About 0.1 to 0.2 when the pads touch.
%  palm_mm  median wrist-to-middle-knuckle length in mm, to turn gaps into mm.
%  The twin of tap_gap() and palm_length_mm() in analysis/python/taps.py.
% =============================================================================
  thumb = get_position(session, hand, 'thumb_tip');
  index = get_position(session, hand, 'index_tip');
  flat_palm = sqrt(sum((get_position(session, hand, 'middle_mcp') - get_position(session, hand, 'wrist')) .^ 2, 2));
  gap = sqrt(sum((thumb - index) .^ 2, 2)) ./ flat_palm;
  wrist = get_landmark(session, hand, 'wrist', 'world');
  knuckle = get_landmark(session, hand, 'middle_mcp', 'world');
  palm = sqrt(sum((knuckle - wrist) .^ 2, 2));
  present = session.data(:, session.col.([hand '_present'])) == 1;
  gap(~present) = NaN;
  lengths = palm(present);
  if isempty(lengths)
    palm_mm = NaN;
  else
    palm_mm = median(lengths) * 1000;
  end
end
