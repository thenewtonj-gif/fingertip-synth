function windows = task_windows(session)
% =============================================================================
%  TASK_WINDOWS  -  WHEN EACH TASK OF A GUIDED TEST RAN (v0.9)
% =============================================================================
%      windows = task_windows(session);
%      windows.('tap-right')   ->  [start end; ...] in seconds
%
%  Task ids with a dash (tap-right, move-index) are not valid struct field
%  names, so the dash becomes an underscore: windows.tap_right.
%  The twin of task_windows() in analysis/python/range_of_motion.py.
% =============================================================================
  windows = struct();
  open_tasks = struct();
  events = session_events(session);
  for k = 1:numel(events)
    e = events{k};
    if ~isfield(e, 'type') || ~strcmp(e.type, 'task')
      continue;
    end
    task = strrep(e.task, '-', '_');
    t = e.t_ms / 1000;
    if strcmp(e.phase, 'start')
      open_tasks.(task) = t;
    elseif strcmp(e.phase, 'end') && isfield(open_tasks, task)
      span = [open_tasks.(task), t];
      if isfield(windows, task)
        windows.(task) = [windows.(task); span];
      else
        windows.(task) = span;
      end
      open_tasks = rmfield(open_tasks, task);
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
