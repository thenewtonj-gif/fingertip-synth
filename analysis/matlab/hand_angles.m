function A = hand_angles(session, hand)
% =============================================================================
%  HAND_ANGLES  -  JOINT ANGLES, FINGER SPREAD AND THUMB REACH, EVERY FRAME
% =============================================================================
%  HOW TO USE IT
%      A = hand_angles(session, 'right');
%      plot(session.t, A.index_pip)          % index middle joint over time
%
%  WHAT YOU GET BACK
%    A struct of columns, one value per frame (NaN where the hand was not seen):
%      A.index_mcp, A.index_pip, A.index_dip   bend of each joint, degrees
%      (the same for middle, ring, pinky)
%      A.index_total ...                       the three joints added up
%      A.thumb_mcp, A.thumb_ip                 thumb joints (size only, never negative)
%      A.spread_index_middle, A.spread_middle_ring,
%      A.spread_ring_pinky, A.spread_index_pinky   angle between fingers
%      A.thumb_abduction                       thumb swung away from the index finger
%      A.reach_index ... A.reach_pinky         thumb tip to fingertip, palm lengths
%      A.palm_length_mm                        wrist to middle knuckle
%
%    0 degrees = straight, positive = bent towards the palm, negative = bent
%    backwards.
%
%  THE SAME MATH AS THE APP AND THE PYTHON TOOLKIT
%    A line-by-line twin of src/measure/hand-angles.ts and
%    analysis/python/hand_angles.py. Change all three together.
%    How it works, in words, is at the top of hand_angles.py.
% =============================================================================

  names = {'wrist', 'thumb_cmc', 'thumb_mcp', 'thumb_ip', 'thumb_tip', ...
           'index_mcp', 'index_pip', 'index_dip', 'index_tip', ...
           'middle_mcp', 'middle_pip', 'middle_dip', 'middle_tip', ...
           'ring_mcp', 'ring_pip', 'ring_dip', 'ring_tip', ...
           'pinky_mcp', 'pinky_pip', 'pinky_dip', 'pinky_tip'};
  P = cell(1, 21); % P{k} = frames x 3 world positions of landmark k-1
  for k = 1:21
    P{k} = get_landmark(session, hand, names{k}, 'world');
  end
  wrist = P{1};

  % 1. The palm side direction. A left hand is a mirror image: flip it.
  palmar = unit_rows(cross(P{6} - P{18}, P{10} - wrist, 2));
  if strcmp(hand, 'left')
    palmar = -palmar;
  end

  fingers = {'index', 'middle', 'ring', 'pinky'};
  first = [6, 10, 14, 18]; % 1-based number of each finger's knuckle
  palm_length = row_length(P{10} - wrist);
  A = struct();
  bone = cell(1, 4);

  for f = 1:4
    name = fingers{f};
    mcp = P{first(f)}; pip = P{first(f) + 1}; dip = P{first(f) + 2}; tip = P{first(f) + 3};
    metacarpal = mcp - wrist;
    proximal = pip - mcp;
    middle = dip - pip;
    distal = tip - dip;

    % The axis this finger bends around: across the finger, in the palm plate.
    axis = unit_rows(cross(flatten_rows(metacarpal, palmar), palmar, 2));

    A.([name '_mcp']) = asind(max(-1, min(1, row_dot(unit_rows(proximal), palmar))));
    A.([name '_pip']) = signed_bend(proximal, middle, axis);
    A.([name '_dip']) = signed_bend(middle, distal, axis);
    bone{f} = flatten_rows(proximal, palmar);
    A.(['reach_' name]) = row_length(P{5} - tip) ./ palm_length;
  end

  A.thumb_mcp = angle_between(P{3} - P{2}, P{4} - P{3});
  A.thumb_ip = angle_between(P{4} - P{3}, P{5} - P{4});
  pairs = [1 2; 2 3; 3 4; 1 4];
  for k = 1:4
    a = pairs(k, 1); b = pairs(k, 2);
    A.(sprintf('spread_%s_%s', fingers{a}, fingers{b})) = angle_between(bone{a}, bone{b});
  end
  A.thumb_abduction = angle_between(P{3} - P{2}, P{6} - wrist);
  A.palm_length_mm = palm_length * 1000;
  for f = 1:4
    name = fingers{f};
    A.([name '_total']) = A.([name '_mcp']) + A.([name '_pip']) + A.([name '_dip']);
  end
end

% ----- small helpers, each works on many frames (rows) at once ------------------

function d = row_dot(a, b)
  d = sum(a .* b, 2);
end

function n = row_length(a)
  n = sqrt(row_dot(a, a));
end

function u = unit_rows(a)
  n = row_length(a);
  n(n == 0) = 1;
  u = a ./ n;
end

function f = flatten_rows(a, n)
  f = a - row_dot(a, n) .* n;
end

function g = angle_between(a, b)
  g = atan2d(row_length(cross(a, b, 2)), row_dot(a, b));
end

function g = signed_bend(a, b, axis)
  g = angle_between(a, b);
  flip = row_dot(cross(a, b, 2), axis) < 0;
  g(flip) = -g(flip);
end
