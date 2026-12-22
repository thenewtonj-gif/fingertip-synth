function session = load_session(path)
% =============================================================================
%  LOAD_SESSION  -  READ A FINGERTIP SYNTH RECORDING INTO MATLAB (OR GNU OCTAVE)
% =============================================================================
%  HOW TO USE IT
%      session = load_session('../example_session/fingertip_20260101_120000');
%
%    PATH may be the data file (..._frames.csv), the info file (..._meta.json)
%    or just the beginning the two names share. All three load the same thing.
%
%  WHAT YOU GET BACK
%    A "struct": a bundle of named values. Type  session  to see them all.
%
%      session.name           the beginning both file names share
%      session.meta           the info file: camera, settings, notes, events
%      session.columns        the names of all columns, in file order
%      session.col            where each column is, by name. For example
%                             session.col.right_index_tip_x  is a column number
%      session.data           the numbers: one ROW per camera frame, one COLUMN
%                             per name. NaN ("not a number") means missing.
%      session.t              time of every frame in SECONDS, starting at 0
%      session.duration       seconds from the first frame to the last
%      session.frame_rate     frames per second actually achieved
%      session.aspect         picture width / height (1.78 for 1280 x 720)
%      session.markers        times of your markers, in seconds
%      session.marker_labels  the label of each marker
%      session.person         the name typed into the app's Name box ('' if none)
%      session.date_text      the date it was recorded, e.g. 'Sun 20 Dec 2026'
%      session.time_text      the local start time, e.g. '14:05' (old files
%                             without a local time: the UTC time, '14:05 UTC')
%      session.title          a heading with all three, for reports:
%                             'Alex  -  Sun 20 Dec 2026, 14:05'
%
%    Two ways to get at the numbers:
%
%      x   = session.data(:, session.col.right_index_tip_x);   % one column
%      xyz = get_landmark(session, 'right', 'index_tip');      % x, y, z together
%
%  WHAT THE NUMBERS MEAN
%    The file format is described in docs/DATA_FORMAT.md. Read that page once.
%
%  WHAT YOU NEED
%    MATLAB R2016b or newer, or GNU Octave 7 or newer. No toolboxes.
%    This file uses only functions that exist in both programs, so the table
%    is a plain matrix plus a list of names, not a MATLAB "table".
%
%  SPACE FOR LATER MODULES
%    Keep this file small and dependable. New analyses (tremor, tapping, range
%    of motion, smoothness) belong in their own files that start with
%    session = load_session(...). See the README in the analysis folder.
% =============================================================================

  FORMAT_NAME = 'fingertip-synth-session';
  SUPPORTED_MAJOR_VERSION = 1; % the major version of the format this loader understands

  % ----- 1. work out the two file names --------------------------------------
  base = char(path);
  endings = {'_frames.csv', '_meta.json'};
  for k = 1:numel(endings)
    ending = endings{k};
    if numel(base) >= numel(ending) && strcmp(base(end - numel(ending) + 1:end), ending)
      base = base(1:end - numel(ending));
    end
  end
  frames_path = [base '_frames.csv'];
  meta_path = [base '_meta.json'];
  needed = {frames_path, meta_path};
  for k = 1:numel(needed)
    if exist(needed{k}, 'file') ~= 2
      error('load_session:missingFile', ...
        'Cannot find %s. A recording is two files that belong together: ..._frames.csv and ..._meta.json.', needed{k});
    end
  end
  [~, name] = fileparts(frames_path); %            'fingertip_..._frames'
  name = name(1:end - numel('_frames')); %         'fingertip_...'

  % ----- 2. the info file ------------------------------------------------------
  % jsondecode turns the JSON text into nested structs.
  meta = jsondecode(fileread(meta_path));

  if ~isfield(meta, 'format') || ~strcmp(meta.format, FORMAT_NAME)
    error('load_session:wrongFormat', '%s is not a Fingertip Synth session.', meta_path);
  end
  version = meta.formatVersion; %                  text such as '1.0'
  major = sscanf(version, '%d', 1); %              the number before the dot
  if isempty(major) || major ~= SUPPORTED_MAJOR_VERSION
    error('load_session:wrongVersion', ...
      '%s uses format version %s. This loader understands version %d.x. Check docs/DATA_FORMAT.md for what changed.', ...
      meta_path, version, SUPPORTED_MAJOR_VERSION);
  end

  % ----- 3. the data file ------------------------------------------------------
  text = fileread(frames_path);
  text(text == char(13)) = []; %                   drop Windows line endings, if any
  line_break = char(10);

  % The first line holds the column names.
  first_break = find(text == line_break, 1);
  if isempty(first_break)
    error('load_session:noData', '%s holds no data rows.', frames_path);
  end
  columns = strsplit(text(1:first_break - 1), ',');
  body = text(first_break + 1:end);

  % An empty cell means "no measurement" (the hand was not in view). Write NaN
  % into every empty cell, so that each cell holds something to read:
  % a comma that is followed by another comma, a line break or the end of the
  % file gets "NaN" put after it.
  body = regexprep(body, ',(?=,|\n|$)', ',NaN');

  % Now read all numbers in one go and fold them into rows.
  body(body == line_break) = ',';
  numbers = sscanf(body, '%f,');
  column_count = numel(columns);
  if mod(numel(numbers), column_count) ~= 0
    error('load_session:brokenFile', ...
      '%s is damaged: it holds %d numbers, which does not divide into rows of %d columns.', ...
      frames_path, numel(numbers), column_count);
  end
  data = reshape(numbers, column_count, []).'; %   one row per frame

  % A quick check that the file holds what the info file promises.
  if isfield(meta, 'columns') && isfield(meta.columns, 'count') && meta.columns.count ~= column_count
    error('load_session:columnCount', '%s has %d columns, but its info file says %d.', ...
      frames_path, column_count, meta.columns.count);
  end

  % Where each column is, by name:  col.left_wrist_x = 8  and so on.
  col = struct();
  for k = 1:column_count
    col.(columns{k}) = k;
  end

  % ----- 4. time ----------------------------------------------------------------
  t = data(:, col.t_ms) / 1000; %                  milliseconds -> seconds
  if numel(t) > 1
    duration = t(end) - t(1);
    frame_rate = (numel(t) - 1) / duration;
  else
    duration = 0;
    frame_rate = NaN;
  end

  % ----- 5. markers ---------------------------------------------------------------
  events = events_as_cells(meta);
  markers = [];
  marker_labels = {};
  for k = 1:numel(events)
    event = events{k};
    if isfield(event, 'type') && strcmp(event.type, 'marker')
      markers(end + 1) = event.t_ms / 1000; %#ok<AGROW>
      if isfield(event, 'label') && ~isempty(event.label)
        marker_labels{end + 1} = event.label; %#ok<AGROW>
      else
        marker_labels{end + 1} = sprintf('marker %d', numel(markers)); %#ok<AGROW>
      end
    end
  end

  % ----- 6. hand everything back -----------------------------------------------------
  session = struct();
  session.name = name;
  session.meta = meta;
  session.columns = columns;
  session.col = col;
  session.data = data;
  session.t = t;
  session.duration = duration;
  session.frame_rate = frame_rate;
  session.aspect = meta.camera.width / meta.camera.height;
  session.markers = markers;
  session.marker_labels = marker_labels;

  % ----- 7. who and when (format 1.2) ----------------------------------------------
  [session.person, session.date_text, session.time_text] = who_and_when(meta);
  when = {session.date_text, session.time_text};
  when = strjoin(when(~cellfun(@isempty, when)), ', ');
  session.patient = ''; % the patient ID (format 1.6)
  if isfield(meta, 'session') && isfield(meta.session, 'patientId') && ischar(meta.session.patientId)
    session.patient = strtrim(regexprep(meta.session.patientId, '\s+', ' '));
  end
  who = session.person;
  if ~isempty(session.patient)
    if isempty(who), who = session.patient; else, who = [session.patient ' (' who ')']; end
  end
  parts = {who, when};
  parts = parts(~cellfun(@isempty, parts));
  if isempty(parts)
    session.title = name;
  else
    session.title = strjoin(parts, '  -  ');
  end
end


function [person, date_text, time_text] = who_and_when(meta)
% The name, date and local time of a recording, as text.
% Format 1.2 files store the local time (session.startedLocal). Older files
% only have the UTC time; it is used as it is, marked 'UTC'.
  person = '';
  date_text = '';
  time_text = '';
  if ~isfield(meta, 'session')
    return;
  end
  s = meta.session;
  if isfield(s, 'name') && ischar(s.name)
    person = strtrim(regexprep(s.name, '\s+', ' '));
  end
  suffix = '';
  if isfield(s, 'startedLocal') && ischar(s.startedLocal) && ~isempty(s.startedLocal)
    stamp = s.startedLocal;
  elseif isfield(s, 'startedAt') && ischar(s.startedAt) && ~isempty(s.startedAt)
    stamp = s.startedAt;
    suffix = ' UTC';
  else
    return;
  end
  % '2026-12-20T14:05:03' -> numbers. (datenum and weekday work in MATLAB and Octave.)
  parts = sscanf(stamp, '%d-%d-%dT%d:%d');
  if numel(parts) < 5
    return;
  end
  days = {'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'}; % weekday(): 1 = Sunday
  months = {'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'};
  day_name = days{weekday(datenum(parts(1), parts(2), parts(3)))};
  date_text = sprintf('%s %d %s %d', day_name, parts(3), months{parts(2)}, parts(1));
  time_text = sprintf('%02d:%02d%s', parts(4), parts(5), suffix);
end


function events = events_as_cells(meta)
% The events of a session as a list of structs, whatever shape jsondecode
% gave them: it returns a struct array when all events have the same fields,
% a cell array when they differ, and an empty matrix when there are none.
  events = {};
  if ~isfield(meta, 'events') || isempty(meta.events)
    return;
  end
  if iscell(meta.events)
    events = meta.events(:).';
  elseif isstruct(meta.events)
    events = num2cell(meta.events(:).');
  end
end
