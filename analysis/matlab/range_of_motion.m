function results = range_of_motion(path)
% =============================================================================
%  RANGE_OF_MOTION  -  REPORT ON A RANGE OF MOTION TEST
% =============================================================================
%  HOW TO USE IT
%      results = range_of_motion('../sessions/fingertip_20261221_101500');
%
%    Prints, for each hand, the same table as analysis/python/range_of_motion.py
%    (fist, spread, thumb, relax tasks) and returns the numbers:
%
%      results.right.fist.index_pip.most     biggest bend in the fist task
%      results.right.fist.index_pip.least    straightest when open
%      results.right.fist.index_total.arc    total active motion of the finger
%      results.left.spread.spread_index_pinky.most
%      results.left.thumb.reach_pinky.closest
%
%    "most" ignores the top 5% of frames and "least" the bottom 5% (glitches);
%    "closest" is the smallest value after a 3-frame median. See the Python
%    file for the full explanation. Camera estimates, not a diagnosis.
% =============================================================================

  HIGH = 95; LOW = 5; MIN_FRAMES = 10; TOUCH_REACH = 0.25;
  if isstruct(path)
    session = path;
  else
    session = load_session(path);
  end
  hands = {'left', 'right'};
  tasks = {'rest', 'fist', 'spread', 'thumb'};
  fingers = {'index', 'middle', 'ring', 'pinky'};
  windows = task_windows(session);
  whole = isempty(fieldnames(windows));

  fprintf('Session %s\n', session.name);
  fprintf('%s\n', session.title); % name, date and time (v0.7)
  if whole
    fprintf('No task events (not made with the guided test): every number is over the WHOLE recording.\n');
  end

  results = struct();
  for h = 1:2
    hand = hands{h};
    A = hand_angles(session, hand);
    names = fieldnames(A);
    for k = 1:numel(tasks)
      task = tasks{k};
      if whole
        keep = true(size(session.t));
      elseif isfield(windows, task)
        keep = in_windows(session.t, windows.(task));
      else
        continue;
      end
      for n = 1:numel(names)
        name = names{n};
        values = A.(name)(keep);
        values = values(isfinite(values));
        if strcmp(task, 'thumb')
          if strncmp(name, 'reach_', 6)
            r = struct('closest', NaN, 'touched', false, 'frames', numel(values));
            if numel(values) >= MIN_FRAMES
              padded = [values(1); values(:); values(end)];
              m3 = median([padded(1:end-2), padded(2:end-1), padded(3:end)], 2);
              r.closest = min(m3);
              r.touched = r.closest < TOUCH_REACH;
            end
            results.(hand).(task).(name) = r;
          end
        elseif ~strncmp(name, 'reach_', 6) && ~strcmp(name, 'palm_length_mm')
          r = struct('most', NaN, 'least', NaN, 'arc', NaN, 'typical', NaN, 'frames', numel(values));
          if numel(values) >= MIN_FRAMES
            r.most = percentile(values, HIGH);
            r.least = percentile(values, LOW);
            r.arc = r.most - r.least;
            r.typical = median(values);
          end
          results.(hand).(task).(name) = r;
        end
      end
    end
  end

  % ----- the printed table ----------------------------------------------------------
  fprintf('\nFIST, THEN OPEN WIDE (bend in fist / when open), degrees\n');
  fprintf('  %-14s %13s %13s\n', '', 'left', 'right');
  for f = 1:4
    for j = {'mcp', 'pip', 'dip'}
      name = [fingers{f} '_' j{1}];
      fprintf('  %-14s %6.0f / %4.0f %6.0f / %4.0f\n', [fingers{f} ' ' j{1}], ...
        get_value(results, 'left', 'fist', name, 'most'), get_value(results, 'left', 'fist', name, 'least'), ...
        get_value(results, 'right', 'fist', name, 'most'), get_value(results, 'right', 'fist', name, 'least'));
    end
  end
  fprintf('\nTOTAL ACTIVE MOTION (typical about 260)\n');
  for f = 1:4
    name = [fingers{f} '_total'];
    fprintf('  %-14s %13.0f %13.0f\n', fingers{f}, get_value(results, 'left', 'fist', name, 'arc'), get_value(results, 'right', 'fist', name, 'arc'));
  end
  fprintf('\nSPREAD, widest (degrees)\n');
  for name = {'spread_index_middle', 'spread_middle_ring', 'spread_ring_pinky', 'spread_index_pinky', 'thumb_abduction'}
    fprintf('  %-20s %7.0f %13.0f\n', name{1}, get_value(results, 'left', 'spread', name{1}, 'most'), get_value(results, 'right', 'spread', name{1}, 'most'));
  end
  fprintf('\nTHUMB TO FINGERTIP, closest (palm lengths; under %.2f = touching)\n', TOUCH_REACH);
  for f = 1:4
    name = ['reach_' fingers{f}];
    fprintf('  %-14s %13.2f %13.2f\n', fingers{f}, get_value(results, 'left', 'thumb', name, 'closest'), get_value(results, 'right', 'thumb', name, 'closest'));
  end
  fprintf('\nCamera estimates for comparing left with right and day with day. Not a diagnosis.\n');
end

% ----- helpers ------------------------------------------------------------------------

function v = get_value(results, hand, task, name, stat)
  v = NaN;
  if isfield(results, hand) && isfield(results.(hand), task) && isfield(results.(hand).(task), name)
    v = results.(hand).(task).(name).(stat);
  end
end

function p = percentile(values, q)
% The same as numpy's percentile (linear interpolation), without any toolbox.
  s = sort(values(:));
  position = (numel(s) - 1) * q / 100 + 1;
  below = floor(position);
  above = min(below + 1, numel(s));
  p = s(below) + (position - below) * (s(above) - s(below));
end

function windows = task_windows(session)
% struct: windows.fist = [start end; ...] in seconds, from the "task" events.
  windows = struct();
  open_tasks = struct();
  events = {};
  if isfield(session.meta, 'events') && ~isempty(session.meta.events)
    if iscell(session.meta.events)
      events = session.meta.events(:).';
    else
      events = num2cell(session.meta.events(:).');
    end
  end
  for k = 1:numel(events)
    e = events{k};
    if ~isfield(e, 'type') || ~strcmp(e.type, 'task')
      continue;
    end
    t = e.t_ms / 1000;
    if strcmp(e.phase, 'start')
      open_tasks.(e.task) = t;
    elseif strcmp(e.phase, 'end') && isfield(open_tasks, e.task)
      span = [open_tasks.(e.task), t];
      if isfield(windows, e.task)
        windows.(e.task) = [windows.(e.task); span];
      else
        windows.(e.task) = span;
      end
      open_tasks = rmfield(open_tasks, e.task);
    end
  end
  left_open = fieldnames(open_tasks); % a task that never ended: up to the end
  for k = 1:numel(left_open)
    span = [open_tasks.(left_open{k}), session.t(end)];
    if isfield(windows, left_open{k})
      windows.(left_open{k}) = [windows.(left_open{k}); span];
    else
      windows.(left_open{k}) = span;
    end
  end
end

function keep = in_windows(t, spans)
  keep = false(size(t));
  for k = 1:size(spans, 1)
    keep = keep | (t >= spans(k, 1) & t < spans(k, 2));
  end
end
