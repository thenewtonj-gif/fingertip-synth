function [frequencies, amplitudes] = amplitude_spectrum(values_even, rate_hz)
% =============================================================================
%  AMPLITUDE_SPECTRUM  -  HOW STRONGLY EACH RHYTHM IS PRESENT IN A SIGNAL
% =============================================================================
%  HOW TO USE IT
%      [f, a] = amplitude_spectrum(x_even, 60);
%      plot(f, a)
%
%  INPUTS
%    values_even   an evenly sampled signal WITHOUT missing values
%                  (see resample_even, and pick a stretch without NaN)
%    rate_hz       its samples per second
%
%  OUTPUTS
%    frequencies   in Hz (cycles per second), from 0 up to half of rate_hz.
%                  Rhythms faster than half the sampling rate cannot be seen
%                  at all; this is called the Nyquist limit.
%    amplitudes    in the signal's own unit. A clean shake of size A at 5 Hz
%                  shows up as a peak of height A at 5 Hz.
%
%  No toolbox is needed: the fade-in-and-out window is written out below.
% =============================================================================

  values = values_even(:);
  n = numel(values);

  values = values - mean(values); %                        remove the resting position
  window = 0.5 - 0.5 * cos(2 * pi * (0:n - 1).' / (n - 1)); % "Hann window": fade in and out,
  %                                                          to avoid artefacts from the cut edges
  transformed = fft(values .* window);

  half = floor(n / 2) + 1; %                               keep 0 Hz up to the Nyquist limit
  frequencies = (0:half - 1).' * rate_hz / n;
  amplitudes = abs(transformed(1:half)) * 2 / sum(window);
end
