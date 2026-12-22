function ok = check_tests_example()
% =============================================================================
%  CHECK_TESTS_EXAMPLE  -  DO MATLAB AND PYTHON AGREE ON THE v0.9 TESTS?
% =============================================================================
%  Runs tapping, rhythm, independence and tremor on the made-up recordings in
%  analysis/example_tests and compares every number with the results files
%  the Python reports wrote next to them (..._tapping_results.csv and so on).
%  (analysis/python/make_example_tests.py checks the numbers against the
%  true values the recordings were built from.)
%
%      check_tests_example
% =============================================================================

  here = fileparts(mfilename('fullpath'));
  folder = fullfile(here, '..', 'example_tests');
  names = {'tapping', 'rhythm', 'independence', 'tremor'};
  ok = true;
  for k = 1:numel(names)
    name = names{k};
    base = fullfile(folder, ['fingertip_' name '_example']);
    results = feval(name, base);
    [compared, worst, missing] = compare_rows(results.rows, [base '_' name '_results.csv']);
    good = compared >= 10 && worst < 0.002 && missing == 0;
    ok = ok && good;
    if good, verdict = 'ok'; else, verdict = 'MISMATCH'; end
    fprintf('\n==> %-13s compared %3d numbers with Python, largest relative difference %.5f, missing %d: %s\n\n', ...
      name, compared, worst, missing, verdict);
  end
  if ok
    fprintf('RESULT: MATLAB agrees with Python on all four tests.\n');
  else
    fprintf('RESULT: MISMATCH. Something differs between the MATLAB and Python code.\n');
  end
end

function [compared, worst, missing] = compare_rows(rows, csv_path)
  text = fileread(csv_path);
  lines = regexp(text, '\r?\n', 'split');
  header = strsplit(lines{1}, ',');
  at = @(column) find(strcmp(header, column), 1);
  c_hand = at('hand'); c_task = at('task'); c_measure = at('measure'); c_value = at('value');
  compared = 0; worst = 0; missing = 0;
  for k = 2:numel(lines)
    cells = strsplit(lines{k}, ',');
    if numel(cells) < c_value, continue; end
    match = find(strcmp(rows(:, 1), cells{c_hand}) & strcmp(rows(:, 2), cells{c_task}) & strcmp(rows(:, 3), cells{c_measure}), 1);
    if isempty(match)
      missing = missing + 1;
      fprintf('   not in MATLAB: %s %s %s\n', cells{c_hand}, cells{c_task}, cells{c_measure});
      continue;
    end
    m = double(rows{match, 4});
    if isempty(cells{c_value})
      if isfinite(m), worst = max(worst, 1); end % Python had no value, MATLAB has one
      continue;
    end
    p = str2double(cells{c_value});
    worst = max(worst, abs(m - p) / max(1, abs(p)));
    compared = compared + 1;
  end
end
