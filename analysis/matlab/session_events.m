function events = session_events(session)
% SESSION_EVENTS  The recording's events as a cell array of structs (v0.9).
%   jsondecode gives a struct array when all events have the same fields, a
%   cell array when they differ and [] when there are none; this evens that out.
  events = {};
  meta = session.meta;
  if ~isfield(meta, 'events') || isempty(meta.events)
    return;
  end
  if iscell(meta.events)
    events = meta.events(:).';
  elseif isstruct(meta.events)
    events = num2cell(meta.events(:).');
  end
end
