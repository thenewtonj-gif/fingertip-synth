function xy = get_position(session, hand, landmark, mirrored)
% =============================================================================
%  GET_POSITION  -  THE FLAT POSITION OF ONE POINT, IN HONEST UNITS
% =============================================================================
%  HOW TO USE IT
%      xy = get_position(session, 'right', 'index_tip');         % as recorded
%      xy = get_position(session, 'right', 'index_tip', true);   % as seen on screen
%
%  WHAT YOU GET BACK
%    One row per frame and two columns, x and y, in "picture heights".
%
%    The raw x and y in the file are fractions of the picture's width and
%    height, so a step of 0.1 sideways is a longer real distance than a step
%    of 0.1 downward (the picture is wider than tall). Here x is multiplied by
%    width / height. After that, 0.1 is the same real distance in both
%    directions, and distances and speeds come out right.
%
%    mirrored = true flips x, to match what the player saw on screen.
% =============================================================================

  if nargin < 4
    mirrored = false;
  end
  xyz = get_landmark(session, hand, landmark);
  x = xyz(:, 1);
  if mirrored
    x = 1 - x;
  end
  xy = [x * session.aspect, xyz(:, 2)];
end
