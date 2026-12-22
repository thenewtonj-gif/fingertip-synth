function ok = check_rom_example()
% =============================================================================
%  CHECK_ROM_EXAMPLE  -  DO MATLAB AND PYTHON AGREE ON THE RANGE OF MOTION?
% =============================================================================
%  Runs range_of_motion on the made-up test in analysis/example_rom_session
%  and compares every number with the results file the Python report wrote
%  next to it (fingertip_20260102_100000_rom_results.csv), and with the true
%  values stored in the recording's info file.
%
%      check_rom_example
% =============================================================================

  here = fileparts(mfilename('fullpath'));
  base = fullfile(here, '..', 'example_rom_session', 'fingertip_20260102_100000');
  results = range_of_motion(base);

  % ----- 1. against the Python results file ----------------------------------------
  text = fileread([base '_rom_results.csv']);
  lines = regexp(text, '\r?\n', 'split');
  worst = 0; compared = 0;
  % Find the columns by their names (since v0.7 the file also has name, date and time).
  header = strsplit(lines{1}, ',');
  at = @(column) find(strcmp(header, column), 1);
  c_hand = at('hand'); c_task = at('task'); c_name = at('measure'); c_stat = at('statistic'); c_value = at('value');
  for k = 2:numel(lines)
    cells = strsplit(lines{k}, ',');
    if numel(cells) < c_value || isempty(cells{c_value})
      continue;
    end
    hand = cells{c_hand}; task = cells{c_task}; name = cells{c_name}; stat = cells{c_stat};
    python_value = str2double(cells{c_value});
    if ~isfield(results, hand) || ~isfield(results.(hand), task) || ~isfield(results.(hand).(task), name)
      continue;
    end
    matlab_value = double(results.(hand).(task).(name).(stat));
    worst = max(worst, abs(matlab_value - python_value));
    compared = compared + 1;
  end
  fprintf('\nCompared %d numbers with the Python results: largest difference %.4f\n', compared, worst);
  ok = compared > 300 && worst < 0.01;

  % ----- 2. against the truth -----------------------------------------------------------
  example = load_session(base);
  truth = example.meta.addOns.simulation.truth;
  for hand = {'left', 'right'}
    h = hand{1};
    tam = mean([results.(h).fist.index_total.arc, results.(h).fist.middle_total.arc, ...
                results.(h).fist.ring_total.arc, results.(h).fist.pinky_total.arc]);
    spread = results.(h).spread.spread_index_pinky.most;
    fprintf('%-5s total active motion: made %5.1f, found %5.1f   widest spread: made %4.1f, found %4.1f\n', ...
      h, truth.(h).totalActiveMotionDeg, tam, truth.(h).widestIndexPinkySpreadDeg, spread);
    ok = ok && abs(tam - truth.(h).totalActiveMotionDeg) < 8 && abs(spread - truth.(h).widestIndexPinkySpreadDeg) < 4;
  end
  if ok
    fprintf('RESULT: MATLAB agrees with Python and recovers the made-up values.\n');
  else
    fprintf('RESULT: MISMATCH. Something differs between the MATLAB and Python code.\n');
  end
end
