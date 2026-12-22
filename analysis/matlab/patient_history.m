function history = patient_history(who, folders, also_name)
% =============================================================================
%  PATIENT_HISTORY  -  ONE PERSON'S TESTS OVER TIME (v0.11)
% =============================================================================
%  HOW TO USE IT
%      patient_history('P001')                            % in ~/Downloads and ../sessions
%      patient_history('P001', '../sessions')             % in this folder
%      patient_history('P001', {'~/Downloads', '../sessions'})
%      patient_history('P001', '~/Downloads', 'Alex')    % also older recordings that have
%                                                         % no patient ID but this name
%                                                         % ('no-name' = neither ID nor name)
%      history = patient_history(...)                     % history.rows: the daily values
%
%  Measures every test of this person again and prints the main numbers: the
%  first day, the newest day, the change, the usual range (from the earlier
%  days) and whether there is a steady trend. Also draws them over time. The
%  method and the numbers are those of analysis/python/history.py; read its
%  header for what they mean.
%
%  history.rows has one line per day, hand and measure:
%      test, condition, date, hand, measure, value, tests that day
%
%  Folders are searched without their sub-folders. (The function is not called
%  "history" because GNU Octave already has a command with that name.)
%  Camera estimates, for comparing over time. Not a diagnosis.
% =============================================================================

  here = fileparts(mfilename('fullpath'));
  if nargin < 2 || isempty(folders), folders = {'~/Downloads', fullfile(here, '..', 'sessions')}; end
  if ischar(folders), folders = {folders}; end
  if nargin < 3, also_name = ''; end

  recordings = find_tests(folders);
  chosen = pick(recordings, who, also_name);
  if isempty(chosen)
    fprintf('No finished test recordings of %s found in: %s\n', who, strjoin(folders, ', '));
    history = struct('rows', {{}});
    return;
  end

  % ----- measure every recording ---------------------------------------------------
  % values: test, condition, day number, hand, measure, value
  values = {};
  for k = 1:numel(chosen)
    r = chosen(k);
    fprintf('  measuring %d of %d: %s, %s\n', k, numel(chosen), r.test, datestr(r.start, 'yyyy-mm-dd HH:MM'));
    try
      values = [values; main_numbers(r)]; %#ok<AGROW>
    catch problem
      fprintf('    could not be read: %s\n', problem.message);
    end
  end

  % ----- one value per day, then compare ----------------------------------------------
  history = struct('rows', {{}});
  M = measures();
  fprintf('\nHistory of %s\n', who);
  if isempty(values), fprintf('Nothing could be measured.\n'); return; end
  figure('Name', ['History of ' who]);
  groups = unique(strcat(values(:, 1), '|', values(:, 2)));
  order = zeros(1, numel(groups)); % in the order of the measures below
  for g = 1:numel(groups)
    name = strtok(groups{g}, '|');
    order(g) = find(strcmp(M(:, 1), name), 1);
  end
  [~, order] = sort(order);
  groups = groups(order);
  graph = 0;
  graphs = 0;
  for g = 1:numel(groups)
    graphs = graphs + sum(strcmp(M(:, 1), strtok(groups{g}, '|')) & cell2mat(M(:, 5)));
  end
  across = ceil(sqrt(graphs));
  down = ceil(graphs / across);
  hands = {'left', 'right'};
  colors = [76 120 168; 245 133 24] / 255;
  markers = {'o', 's'};

  for g = 1:numel(groups)
    parts = strsplit(groups{g}, '|');
    test = parts{1}; condition = parts{2};
    in_group = strcmp(values(:, 1), test) & strcmp(values(:, 2), condition);
    fprintf('\n%s %s\n  %-30s %-6s %8s %8s %8s   %-20s\n', upper(test), condition, '', 'hand', 'first', 'latest', 'change', 'usual range');
    for m = find(strcmp(M(:, 1), test)).'
      if M{m, 5}
        graph = graph + 1;
        subplot(down, across, graph); hold on;
        title(sprintf('%s %s: %s (%s)', test, condition, M{m, 3}, M{m, 4}), 'FontSize', 8);
      end
      for h = 1:2
        these = values(in_group & strcmp(values(:, 4), hands{h}) & strcmp(values(:, 5), M{m, 2}), :);
        if isempty(these), continue; end
        value = cell2mat(these(:, 6)); day = cell2mat(these(:, 3));
        day = day(isfinite(value)); value = value(isfinite(value));
        if isempty(value), continue; end
        days = unique(day);
        average = zeros(size(days));
        for d = 1:numel(days)
          average(d) = mean(value(day == days(d)));
          history.rows(end + 1, :) = {test, condition, datestr(days(d), 'yyyy-mm-dd'), hands{h}, M{m, 2}, average(d), sum(day == days(d))};
        end
        print_line(M{m, 3}, hands{h}, days, average, any(strcmp(M{m, 2}, {'tap_size_change', 'tempo_error'})));
        if M{m, 5}
          plot(days, average, ['-' markers{h}], 'Color', colors(h, :), 'LineWidth', 2, 'MarkerFaceColor', colors(h, :));
        end
      end
      if M{m, 5}, datetick('x', 'dd mmm'); grid on; end
    end
  end
  fprintf('\nBlue circles = left hand, orange squares = right hand. Each point is the average of one day.\n');
  fprintf('Camera estimates, for comparing over time. Not a diagnosis.\n');
end

% ----- the main numbers: test, name, label, unit, in the picture? -------------------------

function M = measures()
  M = {'rom', 'finger_motion', 'Finger motion, average', 'degrees', true};
  fingers = {'index', 'middle', 'ring', 'pinky'};
  for f = 1:4, M(end + 1, :) = {'rom', [fingers{f} '_motion'], ['  ' fingers{f} ' finger'], 'degrees', false}; end %#ok<AGROW>
  M = [M; {
    'rom', 'spread', 'Spread, index to pinky', 'degrees', true
    'rom', 'thumb_away', 'Thumb away from index', 'degrees', true
    'tapping', 'tap_speed', 'Tapping speed', 'taps/s', true
    'tapping', 'tap_size', 'Tap size', 'palm lengths', true
    'tapping', 'tap_unevenness', 'Rhythm variation', '%', true
    'tapping', 'tap_size_change', 'Size, last third vs first', '%', false
    'rhythm', 'click_spread', 'Timing spread to the click', 'ms', true
    'rhythm', 'own_unevenness', 'Variation without the click', '%', true
    'rhythm', 'tempo_error', 'Tempo off by, without click', '%', false
    'independence', 'independence', 'Independence, average', '0 to 1', true}];
  for f = 1:4, M(end + 1, :) = {'independence', [fingers{f} '_independence'], ['  ' fingers{f} ' finger'], '0 to 1', false}; end %#ok<AGROW>
  M = [M; {
    'tremor', 'tremor_size', 'Tremor size, fingertip', 'mm', true
    'tremor', 'tremor_still', 'Tremor while held still', 'mm', true
    'tremor', 'tremor_hz', 'Main frequency, fingertip', 'Hz', false}];
end

function values = main_numbers(r)
  NOISE_FLOOR_MM = 0.3; % as in tremor.py: a smaller shake has no meaningful frequency
  fingers = {'index', 'middle', 'ring', 'pinky'};
  condition = '';
  found = {}; % hand, measure, value
  base = r.base; %#ok<NASGU> (used inside evalc, which keeps the single reports quiet)
  switch r.test
    case 'rom', evalc('R = range_of_motion(base);');
    case 'tapping', evalc('R = tapping(base);');
    case 'rhythm', evalc('R = rhythm(base);');
    case 'independence', evalc('R = independence(base);');
    case 'tremor', evalc('R = tremor(base);');
  end
  if strcmp(r.test, 'rhythm')
    if isfield(R, 'hand')
      condition = sprintf('%.0f BPM', R.tempo_bpm);
      found = {R.hand, 'click_spread', R.asynchrony_sd_ms; R.hand, 'own_unevenness', R.continue_interval_cv_pct; R.hand, 'tempo_error', R.tempo_error_pct};
    end
  else
    for hand = {'left', 'right'}
      h = hand{1};
      if ~isfield(R, h), continue; end
      H = R.(h);
      switch r.test
        case 'rom'
          motion = NaN(1, 4);
          for f = 1:4
            motion(f) = pick_number(H, 'fist', [fingers{f} '_total'], 'arc');
            found(end + 1, :) = {h, [fingers{f} '_motion'], motion(f)}; %#ok<AGROW>
          end
          found = [found; {h, 'finger_motion', mean(motion)
                           h, 'spread', pick_number(H, 'spread', 'spread_index_pinky', 'most')
                           h, 'thumb_away', pick_number(H, 'spread', 'thumb_abduction', 'most')}]; %#ok<AGROW>
        case 'tapping'
          found = [found; {h, 'tap_speed', H.rate; h, 'tap_size', H.amplitude
                           h, 'tap_unevenness', H.interval_cv_pct; h, 'tap_size_change', H.amplitude_change_pct}]; %#ok<AGROW>
        case 'independence'
          score = NaN(1, 4);
          for f = 1:4
            line = strcmp(R.rows(:, 1), h) & strcmp(R.rows(:, 2), ['move-' fingers{f}]) & strcmp(R.rows(:, 3), 'independence');
            if any(line), score(f) = R.rows{find(line, 1), 4}; end
            found(end + 1, :) = {h, [fingers{f} '_independence'], score(f)}; %#ok<AGROW>
          end
          found(end + 1, :) = {h, 'independence', mean(score)}; %#ok<AGROW>
        case 'tremor'
          T = H.fingertip;
          hz = T.peak_hz;
          if ~(T.rms_mm > NOISE_FLOOR_MM), hz = NaN; end
          found = [found; {h, 'tremor_size', T.rms_mm; h, 'tremor_still', T.still_rms_mm; h, 'tremor_hz', hz}]; %#ok<AGROW>
      end
    end
  end
  values = cell(size(found, 1), 6);
  for k = 1:size(found, 1)
    values(k, :) = {r.test, condition, floor(r.start), found{k, 1}, found{k, 2}, double(found{k, 3})};
  end
end

function v = pick_number(H, task, name, stat)
  v = NaN;
  if isfield(H, task) && isfield(H.(task), name), v = H.(task).(name).(stat); end
end

% ----- first, newest, change, usual range, trend ----------------------------------------------

function print_line(label, hand, days, v, signed)
  t_table = [12.706 4.303 3.182 2.776 2.571 2.447 2.365 2.306 2.262 2.228 2.201 2.179 2.160 2.145 2.131 ...
             2.120 2.110 2.101 2.093 2.086 2.080 2.074 2.069 2.064 2.060 2.056 2.052 2.048 2.045 2.042];
  student_t = @(freedom) t_table(min(freedom, numel(t_table)));
  n = numel(v);
  usual = '-'; marks = '';
  if n >= 4 % three earlier days and the newest one
    earlier = v(1:end - 1);
    spread = std(earlier);
    if spread > 1e-9
      half = student_t(n - 2) * spread * sqrt(1 + 1 / (n - 1));
      low = mean(earlier) - half; high = mean(earlier) + half;
      if ~signed, low = max(low, 0); end % a speed or a size cannot be below zero
      usual = sprintf('%.2f to %.2f', low, high);
      if v(end) > high, marks = ' above'; elseif v(end) < low, marks = ' below'; end
    end
    x = days(:) - mean(days); y = v(:) - mean(v);
    if sum(y .^ 2) > 1e-18
      slope = sum(x .* y) / sum(x .^ 2);
      wobble = sqrt(sum((y - slope * x) .^ 2) / (n - 2) / sum(x .^ 2));
      if abs(slope) > student_t(n - 2) * wobble
        if slope > 0, marks = [marks ' rising']; else, marks = [marks ' falling']; end
      end
    end
  end
  if n > 1, change = sprintf('%+.2f', v(end) - v(1)); else, change = '-'; end
  if ~isempty(marks), marks = ['<-' marks]; end
  fprintf('  %-30s %-6s %8.2f %8.2f %8s   %-20s %s\n', label, hand, v(1), v(end), change, usual, marks);
end

% ----- finding the recordings -------------------------------------------------------------------

function list = find_tests(folders)
% Finished test recordings, oldest first; a copy of the same recording counts once.
  list = struct('base', {}, 'patient', {}, 'name', {}, 'test', {}, 'start', {});
  seen = {};
  for f = 1:numel(folders)
    folder = folders{f};
    if ~isempty(folder) && folder(1) == '~', folder = [getenv('HOME') folder(2:end)]; end
    files = dir(fullfile(folder, 'fingertip_*_meta.json'));
    for k = 1:numel(files)
      base = fullfile(folder, files(k).name(1:end - numel('_meta.json')));
      if exist([base '_frames.csv'], 'file') ~= 2, continue; end
      try
        meta = jsondecode(fileread([base '_meta.json']));
        s = meta.session;
        test = '';
        if isfield(meta, 'measurement')
          if isfield(meta.measurement, 'test')
            test = meta.measurement.test;
          elseif isfield(meta.measurement, 'protocol') && strcmp(meta.measurement.protocol.id, 'hand-range-of-motion')
            test = 'rom'; % before 0.9
          end
        end
        if ~any(strcmp(test, {'rom', 'tapping', 'rhythm', 'independence', 'tremor'})), continue; end
        if isfield(meta.measurement, 'result') && isfield(meta.measurement.result, 'completed') && ~meta.measurement.result.completed
          fprintf('Not used, stopped before the end: %s\n', files(k).name);
          continue;
        end
        if isfield(s, 'startedLocal'), stamp = s.startedLocal; else, stamp = s.startedAt; end % older files: UTC
        parts = sscanf(stamp, '%d-%d-%dT%d:%d:%d').';
        key = [s.startedAt '|' test '|' num2str(s.frameCount)];
        if any(strcmp(seen, key)), continue; end
        seen{end + 1} = key; %#ok<AGROW>
        list(end + 1) = struct('base', base, 'patient', text_of(s, 'patientId'), 'name', text_of(s, 'name'), 'test', test, 'start', datenum(parts)); %#ok<AGROW>
      catch
        fprintf('Skipped an info file that could not be read: %s\n', files(k).name);
      end
    end
  end
  [~, order] = sort([list.start]);
  list = list(order);
end

function value = text_of(s, key)
  value = '';
  if isfield(s, key) && ischar(s.(key)), value = s.(key); end
end

function chosen = pick(list, who, also_name)
% By patient ID; if nobody has that ID, by name among the recordings without an ID.
  plain = @(text) lower(regexprep(text, '\s', ''));
  if isempty(list), chosen = list; return; end
  ids = cellfun(plain, {list.patient}, 'UniformOutput', false);
  names = cellfun(plain, {list.name}, 'UniformOutput', false);
  no_id = cellfun(@isempty, ids);
  names(no_id & cellfun(@isempty, names)) = {'no-name'};
  keep = strcmp(ids, plain(who)) & ~no_id;
  if ~any(keep), keep = no_id & strcmp(names, plain(who)) & ~isempty(plain(who)); end
  if ~isempty(also_name), keep = keep | (no_id & strcmp(names, plain(also_name))); end
  chosen = list(keep);
end
