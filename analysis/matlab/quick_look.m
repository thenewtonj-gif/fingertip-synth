function quick_look(path, save_picture)
% =============================================================================
%  QUICK_LOOK  -  A FIRST LOOK AT ONE RECORDING
% =============================================================================
%  HOW TO USE IT
%      quick_look                                    the example recording
%      quick_look('path/to/fingertip_YYYYMMDD_HHMMSS')
%      quick_look('path/to/fingertip_YYYYMMDD_HHMMSS', true)
%                                 also saves the picture next to the recording
%                                 as ..._quick_look_matlab.png
%
%  WHAT IT DOES
%    Prints a short summary and draws six small graphs, so you can see at a
%    glance whether a take is usable:
%
%      1. where the fingertips went (as the player saw it on screen)
%      2. the height of both index fingertips over time, with your markers
%      3. the speed of both index fingertips over time
%      4. the time between frames (is the camera running evenly?)
%      5. when each hand was in view
%      6. which rhythms are in the movement (a spectrum of each index fingertip)
%
%    In every graph BLUE is the left hand and ORANGE is the right hand.
%
%  THIS IS A STARTING POINT
%    Copy this file when you begin a real analysis. It is the MATLAB twin of
%    analysis/python/quick_look.py and gives the same numbers.
%
%  Works in MATLAB (R2016b or newer) and in GNU Octave (7 or newer).
% =============================================================================

  if nargin < 1 || isempty(path)
    here = fileparts(mfilename('fullpath'));
    path = fullfile(here, '..', 'example_session', 'fingertip_20260101_120000');
  end
  if nargin < 2
    save_picture = false;
  end

  % ----- settings ---------------------------------------------------------------
  HANDS = {'left', 'right'};
  COLORS = {[37 125 224] / 255, [244 114 48] / 255}; % blue for left, orange for right
  TIPS = {'thumb_tip', 'index_tip', 'middle_tip', 'ring_tip', 'pinky_tip'};
  INK = [0.10 0.10 0.10]; %   titles and important text
  SOFT = [0.40 0.40 0.40]; %  marker lines and side notes
  LOWEST_HZ = 0.5; %          slower movement counts as drifting, not as a rhythm

  session = load_session(path);
  t = session.t;
  if numel(t) < 2
    error('quick_look:tooShort', 'This recording has fewer than two frames, so there is nothing to draw.');
  end
  gaps = diff(t) * 1000; % milliseconds between frames
  rate = max(1, round(session.frame_rate)); % the even time grid used for the spectra

  % ----- the printed summary ------------------------------------------------------
  fprintf('Session      %s\n', session.name);
  if ~isempty(session.person)
    fprintf('Name         %s\n', session.person);
  end
  fprintf('Recorded     %s, %s  (%s)\n', session.date_text, session.time_text, session.meta.session.timeZone);
  fprintf('Length       %.2f s, %d frames, %.1f frames per second\n', session.duration, numel(t), session.frame_rate);
  fprintf('Camera       %s, %d x %d\n', session.meta.camera.label, session.meta.camera.width, session.meta.camera.height);
  fprintf('Clock        %s\n', session.meta.timing.source);
  if isfield(session.meta, 'setupCheck') && isstruct(session.meta.setupCheck)
    fprintf('Setup check  %s\n', session.meta.setupCheck.overall); % since app v0.8
  end
  if isfield(session.meta, 'measurement') && isfield(session.meta.measurement, 'test') % since app v0.9
    fprintf('Test         %s  (report: %s(path))\n', session.meta.measurement.test, ...
      strrep(strrep(session.meta.measurement.test, 'rom', 'range_of_motion'), '-', '_'));
  end
  fprintf('Frame gaps   median %.1f ms, shortest %.1f ms, longest %.1f ms\n', median(gaps), min(gaps), max(gaps));
  present = cell(1, 2);
  for h = 1:2
    present{h} = session.data(:, session.col.([HANDS{h} '_present'])) == 1;
    fprintf('%-12s in view for %.0f%% of the frames\n', capitalised(HANDS{h}), 100 * mean(present{h}));
  end
  for k = 1:numel(session.markers)
    fprintf('  marker     at %.2f s: %s\n', session.markers(k), session.marker_labels{k});
  end
  notes = one_line(session.meta.session.notes);
  if ~isempty(notes)
    fprintf('Notes        %s\n', notes);
  end

  % The spectra are worked out once, here, and drawn further down.
  spectra = cell(1, 2);
  for h = 1:2
    [f, a] = movement_spectrum(session, HANDS{h}, 'index_tip', rate);
    [peak_hz, peak_size] = strongest_rhythm(f, a, LOWEST_HZ);
    spectra{h} = struct('f', f, 'a', a, 'peak_hz', peak_hz, 'peak_size', peak_size);
    if ~isnan(peak_hz)
      fprintf('%-12s index fingertip: strongest rhythm is %.2f Hz (size %.4f picture heights)\n', ...
        capitalised(HANDS{h}), peak_hz, peak_size);
    end
  end

  % ----- the picture ------------------------------------------------------------------
  figure('Name', session.title, 'Color', 'w', 'Position', [40 40 1500 900]);

  % The heading: a strip along the top with the name, your notes and the colour key.
  axes('Position', [0 0.955 1 0.045], 'Visible', 'off');
  hold on;
  axis([0 1 0 1]);
  heading = sprintf('%s     %.1f s at %.1f frames per second', session.title, session.duration, session.frame_rate);
  % 'Interpreter', 'none' keeps the underscores in names from being read as
  % "make the next letter a subscript".
  text(0.01, 0.72, heading, 'FontWeight', 'bold', 'FontSize', 11, 'Color', INK, 'Interpreter', 'none');
  if ~isempty(notes)
    if numel(notes) > 150
      notes = [notes(1:147) '...'];
    end
    text(0.01, 0.22, ['Notes: ' notes], 'FontSize', 9, 'Color', SOFT, 'Interpreter', 'none');
  end
  for h = 1:2
    x = 0.80 + 0.10 * (h - 1);
    plot([x, x + 0.02], [0.72 0.72], 'Color', COLORS{h}, 'LineWidth', 3);
    text(x + 0.025, 0.72, [HANDS{h} ' hand'], 'FontSize', 10, 'Color', INK);
  end
  axis off;

  % ----- 1. fingertip paths, as the player saw them -----------------------------
  subplot(2, 3, 1);
  hold on;
  for h = 1:2
    for k = 1:numel(TIPS)
      xy = get_position(session, HANDS{h}, TIPS{k}, true); % true = mirrored, as on screen
      % The index fingertip (the one graphs 2, 3 and 6 look at) is drawn thick;
      % the other four fingertips are thin and faint.
      if strcmp(TIPS{k}, 'index_tip')
        plot(xy(:, 1), xy(:, 2), 'Color', COLORS{h}, 'LineWidth', 2);
      else
        plot(xy(:, 1), xy(:, 2), 'Color', faint(COLORS{h}), 'LineWidth', 0.5);
      end
    end
  end
  axis equal; %                                  one step sideways looks as long as one step down
  axis([0 session.aspect 0 1]);
  set(gca, 'YDir', 'reverse'); %                 y runs downward in pictures
  tidy('Fingertip paths as seen on screen (thick: index)', 'across, in picture heights', 'down, in picture heights', INK);

  % ----- 2. height of the index fingertips ---------------------------------------
  subplot(2, 3, 2);
  hold on;
  for h = 1:2
    xyz = get_landmark(session, HANDS{h}, 'index_tip');
    plot(t, 1 - xyz(:, 2), 'Color', COLORS{h}, 'LineWidth', 1.5);
  end
  % Your markers: a dashed line with its label written along it.
  limits = ylim;
  nudge = 0.025 * (t(end) - t(1)); % how far left of its line a label is written
  for k = 1:numel(session.markers)
    m = session.markers(k);
    plot([m m], limits, '--', 'Color', SOFT, 'LineWidth', 1);
    text(m - nudge, limits(2), [session.marker_labels{k} ' '], 'Rotation', 90, 'HorizontalAlignment', 'right', ...
      'VerticalAlignment', 'middle', 'Color', SOFT, 'FontSize', 8, 'Interpreter', 'none');
  end
  ylim(limits);
  xlim([t(1) t(end)]);
  tidy('Index fingertip height (dashed: markers)', 'time, seconds', 'height (0 = bottom of picture, 1 = top)', INK);

  % ----- 3. speed of the index fingertips ----------------------------------------
  subplot(2, 3, 3);
  hold on;
  for h = 1:2
    xy = get_position(session, HANDS{h}, 'index_tip');
    % Speed from the real timestamps, so uneven frame spacing is handled.
    % (This is the raw speed: it includes the tracker's jitter.)
    speed = hypot(gradient(xy(:, 1), t), gradient(xy(:, 2), t));
    plot(t, speed, 'Color', COLORS{h}, 'LineWidth', 1.5);
  end
  limits = ylim;
  ylim([0 limits(2)]);
  xlim([t(1) t(end)]);
  tidy('Index fingertip speed (raw, unsmoothed)', 'time, seconds', 'picture heights per second', INK);

  % ----- 4. time between frames ----------------------------------------------------
  % This graph is about the whole recording, not about a hand, so it is black.
  subplot(2, 3, 4);
  plot(t(2:end), gaps, 'Color', INK, 'LineWidth', 1);
  ylim([0, max(gaps) * 1.25]);
  xlim([t(1) t(end)]);
  text(0.98, 0.95, sprintf('median %.1f ms, longest %.1f ms', median(gaps), max(gaps)), 'Units', 'normalized', ...
    'HorizontalAlignment', 'right', 'VerticalAlignment', 'top', 'Color', SOFT, 'FontSize', 9);
  tidy('Time between frames (flat is good)', 'time, seconds', 'milliseconds', INK);

  % ----- 5. when each hand was in view -----------------------------------------------
  subplot(2, 3, 5);
  hold on;
  row_labels = cell(1, 2);
  typical_gap = median(diff(t));
  for h = 1:2
    % One bar per unbroken stretch in which the hand was in view.
    steps = diff([false; present{h}; false]); %   +1 where a stretch starts, -1 just after it ends
    starts = find(steps == 1);
    ends = find(steps == -1) - 1;
    for k = 1:numel(starts)
      from = t(starts(k));
      to = t(ends(k)) + typical_gap; %            the last frame lasts one frame too
      patch([from to to from], h + [-0.14 -0.14 0.14 0.14], COLORS{h}, 'EdgeColor', 'none');
    end
    row_labels{h} = sprintf('%s %.0f%%', HANDS{h}, 100 * mean(present{h}));
  end
  set(gca, 'YTick', [1 2], 'YTickLabel', row_labels, 'YDir', 'reverse'); % first hand on top
  ylim([0.5 2.5]);
  xlim([t(1), t(end) + typical_gap]);
  tidy('Hand in view', 'time, seconds', '', INK);

  % ----- 6. rhythms in the movement ------------------------------------------------
  % One small graph per hand, each with its own height scale. (On one shared
  % scale a big movement of one hand would flatten a small tremor of the other.)
  % They sit in rows 3 and 4 of a grid with 4 rows and 3 columns.
  for h = 1:2
    subplot(4, 3, 6 + 3 * h);
    hold on;
    s = spectra{h};
    if isempty(s.f)
      text(0.5, 0.5, 'not enough unbroken data', 'Units', 'normalized', 'HorizontalAlignment', 'center', 'Color', SOFT);
    else
      shown = s.f >= LOWEST_HZ; % leave out slow drifting
      plot(s.f(shown), s.a(shown), 'Color', COLORS{h}, 'LineWidth', 1.5);
      top = max(s.a(shown));
      if top > 0
        ylim([0, top * 1.35]);
      end
      % Mark the strongest rhythm with a dot and write its frequency beside it.
      if ~isnan(s.peak_hz)
        plot(s.peak_hz, s.peak_size, 'o', 'MarkerSize', 7, 'MarkerFaceColor', COLORS{h}, 'MarkerEdgeColor', 'w');
        text(s.peak_hz, s.peak_size, sprintf('   %.1f Hz', s.peak_hz), 'Color', INK, 'FontSize', 9);
      end
    end
    xlim([0, rate / 2]); % half the sampling rate is the fastest rhythm that can be seen
    text(0.98, 0.88, [HANDS{h} ' index'], 'Units', 'normalized', 'HorizontalAlignment', 'right', 'Color', INK, 'FontSize', 9);
    if h == 1
      tidy('Rhythms in the index fingertip movement', '', 'size (picture heights)', INK);
    else
      tidy('', 'cycles per second (Hz)', 'size (picture heights)', INK);
    end
  end

  % ----- save the picture, if asked ---------------------------------------------------
  if save_picture
    base = regexprep(char(path), '(_frames\.csv|_meta\.json)$', '');
    out = [base '_quick_look_matlab.png'];
    print(gcf, out, '-dpng', '-r110');
    fprintf('Saved the picture: %s\n', out);
  end
end


% -----------------------------------------------------------------------------
%  Small helpers used only in this file
% -----------------------------------------------------------------------------

function tidy(heading, x_label, y_label, ink)
% Title, axis labels and a faint grid for the current graph.
  if ~isempty(heading)
    title(heading, 'Color', ink, 'FontWeight', 'bold');
  end
  if ~isempty(x_label)
    xlabel(x_label);
  end
  if ~isempty(y_label)
    ylabel(y_label);
  end
  grid on;
  box off;
end


function color = faint(color)
% The same colour, mixed with white.
  color = 1 - 0.45 * (1 - color);
end


function text_out = capitalised(text_in)
% 'left' -> 'Left'
  text_out = [upper(text_in(1)) text_in(2:end)];
end


function text_out = one_line(text_in)
% Notes may hold line breaks. This puts them on one line.
  if isempty(text_in) || ~ischar(text_in)
    text_out = '';
    return;
  end
  text_out = strtrim(regexprep(text_in, '\s+', ' '));
end
