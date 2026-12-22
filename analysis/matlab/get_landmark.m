function xyz = get_landmark(session, hand, landmark, kind)
% =============================================================================
%  GET_LANDMARK  -  ONE POINT OF ONE HAND OVER TIME
% =============================================================================
%  HOW TO USE IT
%      xyz = get_landmark(session, 'right', 'index_tip');           % image
%      xyz = get_landmark(session, 'right', 'index_tip', 'world');  % world
%
%  WHAT YOU GET BACK
%    A matrix with one row per frame and three columns.
%
%    'image' (the default): x, y, z. x and y are fractions of the camera
%       picture (0..1), x from its left edge, y from its top edge, NOT
%       mirrored. z is depth relative to the wrist.
%    'world': wx, wy, wz in METRES from the centre of the hand. Good for the
%       SHAPE of the hand (finger lengths, joint angles), not for where it is.
%
%    Rows where the hand was not in view are NaN.
%
%  THE NAMES
%    hand:      'left' or 'right' (the player's own left and right hands)
%    landmark:  wrist, thumb_cmc, thumb_mcp, thumb_ip, thumb_tip,
%               index_mcp, index_pip, index_dip, index_tip, and the same four
%               (mcp, pip, dip, tip) for middle, ring and pinky.
% =============================================================================

  if nargin < 4
    kind = 'image';
  end
  if strcmp(kind, 'world')
    axis_names = {'wx', 'wy', 'wz'};
  elseif strcmp(kind, 'image')
    axis_names = {'x', 'y', 'z'};
  else
    error('get_landmark:kind', 'The fourth input must be ''image'' or ''world'', not ''%s''.', kind);
  end

  xyz = zeros(size(session.data, 1), 3);
  for k = 1:3
    % Column names follow the pattern hand_landmark_axis, e.g. left_index_tip_x.
    column = sprintf('%s_%s_%s', hand, landmark, axis_names{k});
    if ~isfield(session.col, column)
      error('get_landmark:name', ...
        'There is no column called %s. Check the hand (''left'' or ''right'') and the landmark name.', column);
    end
    xyz(:, k) = session.data(:, session.col.(column));
  end
end
