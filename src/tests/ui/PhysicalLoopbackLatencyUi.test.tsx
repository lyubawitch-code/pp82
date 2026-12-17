// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionDiagnosticsSnapshot } from '../../engine/AudioEngine';
import {
  type DiagnosticExperimentReport,
  getLogicalAudioContextId,
  PhysicalLoopbackLatencyTester,
  type PhysicalLoopbackReport,
} from '../../audio/PhysicalLoopbackLatencyTester';
import { ConnectionDiagnosticDialog } from '../../ui/dialogs/ConnectionDiagnosticDialog';

type TestTransportState = NonNullable<
  ConnectionDiagnosticsSnapshot['audioEngine']['transportState']
>;

function createMockDiagnostics(overrides?: {
  noInputs?: boolean;
  monitoringOn?: boolean;
  monitorLevel?: number;
  inputSelect?: 'mic-line' | 'tape' | 'line';
  transportState?: TestTransportState;
  auxLoopbackActive?: boolean;
  contextState?: AudioContextState | 'uninitialized';
  performanceProfile?: 'balanced' | 'low-latency';
  requestedLatencyHint?: AudioContextLatencyCategory;
  appliedLatencyHint?: AudioContextLatencyCategory | null;
  latencyHintRebuildPending?: boolean;
}): ConnectionDiagnosticsSnapshot {
  const noInputs = overrides?.noInputs ?? false;
  const monitoringOn = overrides?.monitoringOn ?? false;
  const monitorLevel = overrides?.monitorLevel ?? (monitoringOn ? 0.8 : 0);
  const inputSelect = overrides?.inputSelect ?? 'mic-line';
  const transportState = overrides?.transportState ?? 'STOP';
  const auxLoopbackActive = overrides?.auxLoopbackActive ?? false;
  const contextState = overrides?.contextState ?? 'running';
  const performanceProfile = overrides?.performanceProfile ?? 'low-latency';
  const requestedLatencyHint =
    overrides?.requestedLatencyHint ??
    (performanceProfile === 'low-latency' ? 'interactive' : 'balanced');
  const appliedLatencyHint =
    overrides?.appliedLatencyHint !== undefined
      ? overrides.appliedLatencyHint
      : requestedLatencyHint;
  const latencyHintRebuildPending = overrides?.latencyHintRebuildPending ?? false;

  return {
    machineId: 'tascam-246',
    machineName: 'Tascam 246',
    overallStatus: noInputs ? 'yellow' : 'green',
    category: noInputs ? 'no-device' : 'none',
    summaryText: 'Diagnóstico listo',
    actionHint: 'Sin acciones pendientes',
    environment: {
      secureContext: true,
      permissionsPolicyAllowed: true,
      mediaDevicesAvailable: true,
      permissionState: 'granted',
    },
    audioEngine: {
      backend: 'audioworklet',
      contextState,
      transportState,
      auxLoopbackActive,
      selectedOutputDeviceId: 'audiobox-go-out',
      outputSinkApplied: true,
      outputSinkWarning: null,
      deviceSampleRate: 48000,
      projectSampleRate: 48000,
      srcActive: false,
      sampleRateMismatchWarning: null,
      pcmBitDepth: 24,
      error: null,
      status: 'green',
      performanceProfile,
      performanceInstrumentationEnabled: false,
      performanceStats: null,
      latencyBreakdown: {
        inputLatencyMs: 10,
        outputLatencyMs: 50,
        internalBlockSize: 128,
        internalBlockMs: 2.6667,
        pdcLatencySamples: 0,
        pdcLatencyMs: 0,
        limiterLookaheadSamples: 0,
        limiterLookaheadMs: 0,
        srcLatencySamples: 0,
        srcLatencyMs: 0,
        totalEstimatedMs: 60,
        bufferProfileDecoupledFromSampleRate: true,
        isNativeSampleRate: true,
        audioContextAvailable: contextState !== 'uninitialized',
        deviceSampleRate: 48000,
        sessionSampleRate: 48000,
        backend: 'audioworklet',
        extraBackendBlockMs: 0,
        baseLatencyMs: 10,
        baseLatencyKnown: true,
        hardwareOutputLatencyMs: 40,
        reportedOutputLatencyMs: 40,
        outputLatencySource: 'outputLatency',
        timestampOutputLatencyMs: null,
        reportedCaptureLatencyMs: 10,
        reportedCaptureLatencyKnown: true,
        srcInputLatencyMs: 0,
        srcOutputLatencyMs: 0,
        calibrationOffsetMs: 0,
        residualIoOffsetMs: 0,
        manualTrimMs: 0,
        calibrationMethod: 'none',
        calibratedDeviceId: 'audiobox-go-in',
        hasPhysicalLoopbackMeasurement: false,
        physicalLoopbackMeasurementValid: false,
        latencyMeasurementStatus: 'estimated-api',
        hardwareIoLatencyFullyReported: true,
        measuredRoundTripMs: null,
        measuredAtSampleRate: null,
        measuredOutputDeviceId: null,
        measuredAtIso: null,
        sampleRateChangedSinceMeasurement: false,
        outputDeviceChangedSinceMeasurement: false,
        activeMonitorPlaybackDelaySamples: 0,
        activeMonitorPlaybackDelayMs: 0,
        appliedRecordCompensationMs: 50,
        appliedRecordCompensationSamples: 2400,
        monitoringOneWayMs: 60,
        perInputLatencyMs: [],
        perInputReportedKnown: [],
        perInputAlignmentDelaySamples: [],
        perInputSlotDiagnostics: [],
        requestedLatencyHint,
        appliedLatencyHint,
        latencyHintRebuildPending,
      },
    },
    detectedInputs: noInputs
      ? []
      : [
          {
            deviceId: 'audiobox-go-in',
            label: 'PreSonus AudioBox GO',
            groupId: 'grp-1',
            channelCount: 2,
            connected: true,
            isVirtual: false,
            profileName: 'PreSonus AudioBox GO (2×2)',
            confidence: 'high',
          },
        ],
    detectedOutputs: noInputs
      ? []
      : [
          {
            deviceId: 'audiobox-go-out',
            label: 'Speakers (PreSonus AudioBox GO)',
          },
        ],
    hasEnumeratedDevices: !noInputs,
    micConnected: !noInputs,
    availablePhysicalInputs: noInputs ? 0 : 2,
    lastError: null,
    channels: [
      {
        channelIndex: 0,
        channelNumber: 1,
        inputSelect,
        assignedDeviceId: 'audiobox-go-in',
        assignedDeviceLabel: 'PreSonus AudioBox GO',
        assignedInputChannel: 1,
        assignedInputLabel: '1 Mic/Line',
        availableDeviceChannels: 2,
        streamConnected: !noInputs,
        signalVerified: false,
        liveSignalPeak: 0,
        recArmed: false,
        armedTracks: [],
        monitorEnabled: monitoringOn,
        monitorSource: 'input',
        monitorLevel,
        status: noInputs ? 'yellow' : 'green',
        statusText: 'OK',
      },
    ],
    outputs: {
      masterFader: 0.75,
      phonesLevel: 0.5,
      auxReturnGain: 0,
      monitoringMode: 'remix',
      lineOutStatus: 'green',
      lineOutNote: 'OK',
      phonesStatus: 'green',
      phonesNote: 'OK',
      mixdownWavStatus: 'green',
      mixdownWavNote: 'OK',
    },
  };
}

function buildFakeReport(overrides?: {
  profile?: 'balanced' | 'low-latency';
  experimentMode?: PhysicalLoopbackReport['experimentMode'];
  audioContext?: AudioContext;
  appliedHint?: AudioContextLatencyCategory | null;
  avgMs?: number;
  spreadMs?: number;
  valid?: boolean;
  error?: string | null;
  baseLatencyMs?: number | null;
  outputLatencyMs?: number | null;
  captureLatencyMs?: number | null;
  ctxSampleRate?: number;
  trackSampleRate?: number | null;
  stabilizationRequestedMs?: number;
}): PhysicalLoopbackReport {
  const profile = overrides?.profile ?? 'low-latency';
  const requestedLatencyHint: AudioContextLatencyCategory =
    profile === 'low-latency' ? 'interactive' : 'balanced';
  const appliedLatencyHint =
    overrides?.appliedHint !== undefined ? overrides.appliedHint : requestedLatencyHint;
  const avgMs = overrides?.avgMs ?? 18.4;
  const spreadMs = overrides?.spreadMs ?? 0.6;
  const valid = overrides?.valid ?? true;
  const ctxSampleRate = overrides?.ctxSampleRate ?? 48000;
  const trackSampleRate =
    overrides?.trackSampleRate !== undefined ? overrides.trackSampleRate : ctxSampleRate;
  const sampleRateMismatch =
    trackSampleRate !== null && Math.abs(trackSampleRate - ctxSampleRate) >= 1;
  const stabMs = overrides?.stabilizationRequestedMs ?? 500;

  return {
    reportId: `rep-${profile}-${Math.round(avgMs * 1000)}`,
    status: valid ? 'MEDICIÓN COMPLETADA' : 'MEDICIÓN INVÁLIDA',
    measuredAtIso: '2026-12-17T06:40:00.000Z',
    experimentMode: overrides?.experimentMode ?? 'single',
    audioContextOrigin: 'principal',
    usedTemporaryAudioContext: false,
    audioContextLogicalId: getLogicalAudioContextId(overrides?.audioContext),
    performanceProfile: profile,
    requestedLatencyHint,
    appliedLatencyHint,
    audioBackend: 'audioworklet',
    workletQuantumFrames: 128,
    contextState: 'running',
    inputDeviceId: 'audiobox-go-in',
    inputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
    inputChannelIndex: 0,
    outputDeviceId: 'audiobox-go-out',
    outputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
    outputChannelIndex: 0,
    outputSinkApplied: true,
    outputSinkWarning: null,
    outputDeviceInfo: {
      requestedOutputDeviceId: 'audiobox-go-out',
      requestedOutputDeviceLabel: 'Speakers (PreSonus AudioBox GO)',
      availableOutputDevicesCount: 1,
      usingDefaultSystemOutput: false,
      outputSinkApplied: true,
      outputSinkWarning: null,
    },
    inputStreamInfo: {
      selectedInputDeviceId: 'audiobox-go-in',
      selectedInputDeviceLabel: 'PreSonus AudioBox GO (2×2)',
      inputChannelIndex: 0,
      streamId: 'diag-stream-ui-1',
      trackId: 'diag-track-ui-1',
      trackLabel: 'PreSonus AudioBox GO',
      trackReadyState: 'live',
      channelCount: 2,
      reportedSampleRate: trackSampleRate,
      reportedLatencyMs: overrides?.captureLatencyMs !== undefined ? overrides.captureLatencyMs : 11,
    },
    concurrentStreams: {
      verifiableByBrowser: true,
      engineOpenStreamIds: [],
      engineStreamsForSelectedDeviceCount: 0,
      sameDeviceEngineStreamDetected: false,
      diagnosticStreamsOpen: 1,
      totalObservableStreamsInTab: 1,
      note: '1 stream diagnóstico activo.',
    },
    stabilization: {
      requestedMs: stabMs,
      effectiveElapsedMs: stabMs + 3.2,
      confirmed: true,
      audioContextState: 'running',
      trackReadyState: 'live',
      discardedSamples: Math.round((stabMs / 1000) * ctxSampleRate),
      blocksProcessed: Math.ceil(((stabMs / 1000) * ctxSampleRate) / 128),
      hadInputSignalBus: true,
      inputChannelCount: 2,
      firstTrialStartIso: '2026-12-17T06:40:00.500Z',
      note: null,
    },
    sampleRate: ctxSampleRate,
    executionMode: 'audioworklet',
    averageCorrelation: valid ? 0.992 : null,
    apiEstimate: {
      baseLatencyMs: overrides?.baseLatencyMs !== undefined ? overrides.baseLatencyMs : 10,
      outputLatencyMs: overrides?.outputLatencyMs !== undefined ? overrides.outputLatencyMs : 40,
      outputLatencySource: 'outputLatency',
      captureLatencyMs: overrides?.captureLatencyMs !== undefined ? overrides.captureLatencyMs : 11,
      reportedInputSampleRate: trackSampleRate,
      reportedAudioContextSampleRate: ctxSampleRate,
      sampleRateMismatch,
    },
    measurement: valid
      ? {
          valid: true,
          invalidReason: null,
          invalidDetail: null,
          sampleRate: ctxSampleRate,
          requestedTrials: 5,
          completedTrials: 5,
          validTrials: 5,
          averageRoundTripMs: avgMs,
          averageRoundTripSamples: (avgMs / 1000) * ctxSampleRate,
          minRoundTripMs: avgMs - spreadMs / 2,
          maxRoundTripMs: avgMs + spreadMs / 2,
          variabilitySpreadMs: spreadMs,
          variabilityStdDevMs: 0.21,
          symmetricOneWayEstimateMs: avgMs / 2,
          generatorDetectorOffsetSamples: 0,
          generatorDetectorOffsetMs: 0,
          noiseFloorRms: 0.0005,
          noiseFloorPeak: 0.0018,
          trials: Array.from({ length: 5 }, (_, idx) => ({
            trialIndex: idx + 1,
            valid: true,
            invalidReason: null,
            invalidDetail: null,
            roundTripSamples: (avgMs / 1000) * ctxSampleRate,
            roundTripMs: avgMs,
            integerLagSamples: Math.round((avgMs / 1000) * ctxSampleRate),
            fractionalLagSamples: (avgMs / 1000) * ctxSampleRate,
            correlation: 0.992,
            secondaryPeakCorrelation: 0.14,
            peakToSecondaryMargin: 0.852,
            capturePeak: 0.24,
            captureRms: 0.07,
            clipped: false,
            snrDb: 42,
          })),
        }
      : null,
    warnings: sampleRateMismatch
      ? [`Desajuste ${trackSampleRate} Hz vs ${ctxSampleRate} Hz`]
      : [],
    error: overrides?.error ?? null,
  };
}

describe('Intervención 03 — UI MEDICIÓN FÍSICA DE LATENCIA en AudioContext Principal', () => {
  afterEach(() => {
    cleanup();
  });

  it('muestra etiquetas de AudioContext principal, tabla comparativa sin prellenar (Sin medir) y no mide automáticamente', () => {
    const mockMeasure = vi.fn();
    const factory = () =>
      ({
        measure: mockMeasure,
        abort: vi.fn(),
        dispose: vi.fn(),
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    const { rerender } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ noInputs: true }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        physicalLoopbackTesterFactory: factory,
      })
    );

    expect(screen.getByText('MEDICIÓN FÍSICA DE LATENCIA')).toBeTruthy();
    expect(screen.getByTestId('physical-loopback-origin-principal').textContent).toBe(
      'AUDIOCONTEXT PRINCIPAL — MEDICIÓN REAL'
    );
    expect(screen.getByTestId('physical-loopback-origin-no-temp').textContent).toBe(
      'AUDIOCONTEXT TEMPORAL — NO UTILIZADO'
    );
    expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('SIN CONEXIÓN');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('SIN MEDIR');
    expect(screen.getByTestId('compare-balanced-rtl').textContent).toBe('Sin medir');
    expect(screen.getByTestId('compare-lowlatency-rtl').textContent).toBe('Sin medir');
    expect(mockMeasure).not.toHaveBeenCalled();

    rerender(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ noInputs: false }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        physicalLoopbackTesterFactory: factory,
      })
    );

    expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('LISTO PARA MEDIR');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(false);
    expect(mockMeasure).not.toHaveBeenCalled();
  });

  it('bloquea la medición con MON ON (incluso con nivel 0 o inputSelect=tape) y ofrece desactivar MON', () => {
    const onDisableMon = vi.fn();
    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({
          monitoringOn: true,
          monitorLevel: 0,
          inputSelect: 'tape',
          contextState: 'running',
        }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        onDisableExternalSoftwareMonitoring: onDisableMon,
      })
    );

    expect(screen.getByTestId('physical-loopback-safety-alert')).toBeTruthy();
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('physical-loopback-mute-mon-btn'));
    expect(onDisableMon).toHaveBeenCalledTimes(1);
  });

  it('bloquea la medición si el transporte no está en STOP (PLAY, RECORD, PAUSE) o si AUX loopback está activo', () => {
    for (const transportState of ['PLAY', 'RECORD', 'PAUSE'] as TestTransportState[]) {
      const { unmount } = render(
        React.createElement(ConnectionDiagnosticDialog, {
          open: true,
          diagnostics: createMockDiagnostics({ transportState }),
          onClose: vi.fn(),
          onRefresh: vi.fn(),
          onConnectAudioDevice: vi.fn(),
        })
      );
      expect(screen.getByTestId('physical-loopback-safety-alert').textContent).toContain(transportState);
      expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
      unmount();
    }

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics({ auxLoopbackActive: true }),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
      })
    );
    expect(screen.getByTestId('physical-loopback-safety-alert').textContent).toContain('AUX Loopback');
    expect((screen.getByTestId('physical-loopback-start-btn') as HTMLButtonElement).disabled).toBe(true);
  });

  it('pasa la instancia exacta del AudioContext principal al tester, separa RTL de APIs y nunca cierra el contexto principal', async () => {
    const disposeMock = vi.fn();
    const mainCloseSpy = vi.fn(async () => {});
    const mainCtx = {
      state: 'running',
      sampleRate: 48000,
      close: mainCloseSpy,
    } as unknown as AudioContext;

    const fakeReport = buildFakeReport({
      profile: 'low-latency',
      appliedHint: 'interactive',
      avgMs: 18.4,
      spreadMs: 0.6,
    });

    const measureSpy = vi.fn(async (opts) => {
      expect(opts.audioContext).toBe(mainCtx);
      opts?.onProgress?.({
        phase: 'measuring',
        completedTrials: 2,
        totalTrials: 5,
        currentTrialIndex: 3,
      });
      return fakeReport;
    });

    const factory = () =>
      ({
        measure: measureSpy,
        abort: vi.fn(),
        dispose: disposeMock,
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    const { rerender } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtx,
        physicalLoopbackTesterFactory: factory,
      })
    );

    fireEvent.click(screen.getByTestId('physical-loopback-start-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('MEDICIÓN COMPLETADA');
    });

    expect(measureSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('physical-loopback-avg-ms').textContent).toBe('18.40 ms');
    expect(screen.getByTestId('physical-loopback-minmax-ms').textContent).toBe('18.10 / 18.70 ms');
    expect(screen.getByTestId('physical-loopback-variability-ms').textContent).toBe('0.60 ms');
    expect(screen.getByTestId('physical-loopback-valid-count').textContent).toBe('5 / 5');
    expect(screen.getByTestId('physical-loopback-avg-corr').textContent).toBe('0.992');
    expect(screen.getByTestId('physical-loopback-symmetric-estimate').textContent).toContain('9.20 ms');
    expect(screen.getByTestId('physical-loopback-api-estimates').textContent).toContain('10.00 ms');
    expect(screen.getByTestId('physical-loopback-api-estimates').textContent).toContain('40.00 ms');
    expect(screen.getByTestId('physical-loopback-start-btn').textContent).toBe('Repetir medición activa');

    rerender(
      React.createElement(ConnectionDiagnosticDialog, {
        open: false,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtx,
        physicalLoopbackTesterFactory: factory,
      })
    );
    expect(disposeMock).toHaveBeenCalledTimes(1);
    expect(mainCloseSpy).not.toHaveBeenCalled();
  });

  it('ejecuta Comparar A -> B (BALANCED vs LOW LATENCY) validando appliedLatencyHint y detecta comparación inválida si no aplica', async () => {
    const mainCtxBalanced = { state: 'running', sampleRate: 48000 } as unknown as AudioContext;
    const mainCtxLow = { state: 'running', sampleRate: 48000 } as unknown as AudioContext;

    const onPrepareValid = vi.fn(async (profile: 'balanced' | 'low-latency') => ({
      audioContext: profile === 'balanced' ? mainCtxBalanced : mainCtxLow,
      diagnostics: createMockDiagnostics({
        performanceProfile: profile,
        requestedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        appliedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        latencyHintRebuildPending: false,
      }),
    }));

    const validFactory = () =>
      ({
        measure: vi.fn(async (opts) =>
          buildFakeReport({
            profile: opts.performanceProfile ?? 'balanced',
            appliedHint: opts.appliedLatencyHint ?? 'balanced',
            avgMs: opts.performanceProfile === 'low-latency' ? 32.1 : 54.8,
            spreadMs: 0.4,
          })
        ),
        abort: vi.fn(),
        dispose: vi.fn(),
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    const { unmount } = render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtxLow,
        onPrepareLoopbackProfile: onPrepareValid,
        physicalLoopbackTesterFactory: validFactory,
      })
    );

    fireEvent.click(screen.getByTestId('physical-loopback-compare-ab-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('COMPARACIÓN VÁLIDA');
    });

    expect(onPrepareValid).toHaveBeenNthCalledWith(1, 'balanced');
    expect(onPrepareValid).toHaveBeenNthCalledWith(2, 'low-latency');
    expect(screen.getByTestId('compare-balanced-hint').textContent).toBe('balanced');
    expect(screen.getByTestId('compare-lowlatency-hint').textContent).toBe('interactive');
    expect(screen.getByTestId('compare-balanced-rtl').textContent).toBe('54.80 ms');
    expect(screen.getByTestId('compare-lowlatency-rtl').textContent).toBe('32.10 ms');

    unmount();

    // Case where LOW LATENCY does not actually apply interactive (stays balanced) -> invalid comparison
    const onPrepareInvalid = vi.fn(async (profile: 'balanced' | 'low-latency') => ({
      audioContext: mainCtxBalanced,
      diagnostics: createMockDiagnostics({
        performanceProfile: profile,
        requestedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        appliedLatencyHint: 'balanced',
        latencyHintRebuildPending: false,
      }),
    }));

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtxBalanced,
        onPrepareLoopbackProfile: onPrepareInvalid,
        physicalLoopbackTesterFactory: validFactory,
      })
    );

    fireEvent.click(screen.getByTestId('physical-loopback-compare-ab-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('COMPARACIÓN INVÁLIDA');
    });
    expect(screen.getByTestId('physical-loopback-status-badge').textContent).toBe('MEDICIÓN INVÁLIDA');
    expect(screen.getByTestId('compare-lowlatency-rtl').textContent).toBe('Inválida');
  });

  it('conserva métricas completas de A y B, detecta baseLatency idéntica y desajuste de sampleRate, ejecuta Modos A/B/C y exporta JSON sin redondeos', async () => {
    const mainCtxA = { state: 'running', sampleRate: 44100 } as unknown as AudioContext;
    const mainCtxB = { state: 'running', sampleRate: 44100 } as unknown as AudioContext;

    const onPrepare = vi.fn(async (profile: 'balanced' | 'low-latency') => ({
      audioContext: profile === 'balanced' ? mainCtxA : mainCtxB,
      diagnostics: createMockDiagnostics({
        performanceProfile: profile,
        requestedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
        appliedLatencyHint: profile === 'low-latency' ? 'interactive' : 'balanced',
      }),
    }));

    const modeAReport: DiagnosticExperimentReport = {
      experimentId: 'exp-mode-a-1',
      mode: 'mode-a-stable',
      title: 'Modo A — Repetibilidad con AudioContext, MediaStream y nodos estables',
      startedAtIso: '2026-12-17T07:00:00.000Z',
      completedAtIso: '2026-12-17T07:00:05.000Z',
      status: 'COMPLETADO',
      rounds: [
        {
          roundIndex: 1,
          label: 'Ronda 1',
          audioContextLogicalId: getLogicalAudioContextId(mainCtxA),
          contextState: 'running',
          sampleRate: 44100,
          streamId: 'stream-a-1',
          trackId: 'track-a-1',
          reopenedStreamInRound: true,
          rebuiltAudioContextInRound: false,
          report: buildFakeReport({ profile: 'balanced', avgMs: 75.43219, ctxSampleRate: 44100, trackSampleRate: 48000 }),
        },
        {
          roundIndex: 2,
          label: 'Ronda 2',
          audioContextLogicalId: getLogicalAudioContextId(mainCtxA),
          contextState: 'running',
          sampleRate: 44100,
          streamId: 'stream-a-1',
          trackId: 'track-a-1',
          reopenedStreamInRound: false,
          rebuiltAudioContextInRound: false,
          report: buildFakeReport({ profile: 'balanced', avgMs: 75.44219, ctxSampleRate: 44100, trackSampleRate: 48000 }),
        },
        {
          roundIndex: 3,
          label: 'Ronda 3',
          audioContextLogicalId: getLogicalAudioContextId(mainCtxA),
          contextState: 'running',
          sampleRate: 44100,
          streamId: 'stream-a-1',
          trackId: 'track-a-1',
          reopenedStreamInRound: false,
          rebuiltAudioContextInRound: false,
          report: buildFakeReport({ profile: 'balanced', avgMs: 75.43219, ctxSampleRate: 44100, trackSampleRate: 48000 }),
        },
      ],
      sameAudioContextAcrossRounds: true,
      sameStreamAcrossRounds: true,
      sameNodesAcrossRounds: true,
      distinctAudioContextIds: [getLogicalAudioContextId(mainCtxA)],
      distinctStreamIds: ['stream-a-1'],
      roundAveragesMs: [75.43219, 75.44219, 75.43219],
      overallAverageMs: 75.4355233333,
      minRoundAverageMs: 75.43219,
      maxRoundAverageMs: 75.44219,
      interRoundSpreadMs: 0.01,
      interRoundStdDevMs: 0.004714,
      validRounds: 3,
      totalRounds: 3,
      concurrentStreams: {
        verifiableByBrowser: true,
        engineOpenStreamIds: ['engine-str-1'],
        engineStreamsForSelectedDeviceCount: 1,
        sameDeviceEngineStreamDetected: true,
        diagnosticStreamsOpen: 1,
        totalObservableStreamsInTab: 2,
        note: 'Concurrent stream detectado',
      },
      limitationDetected: false,
      limitationReason: null,
      alternativeMethodProposal: null,
      warnings: [],
      error: null,
    };

    const modeCReport: DiagnosticExperimentReport = {
      ...modeAReport,
      experimentId: 'exp-mode-c-1',
      mode: 'mode-c-rebuild-context',
      title: 'Modo C — Reconstrucción de AudioContext principal conservando MediaStream',
      status: 'COMPLETADO CON LIMITACIÓN',
      rounds: [modeAReport.rounds[0]],
      roundAveragesMs: [75.43219],
      validRounds: 1,
      totalRounds: 2,
      streamPreservedAcrossRebuild: false,
      limitationDetected: true,
      limitationReason: 'El track finalizó al cerrar ctx1.',
      alternativeMethodProposal: 'Comparar Modo A y Modo B.',
    };

    const writeTextMock = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const runModeAMock = vi.fn(async () => modeAReport);
    const runModeBMock = vi.fn(async () => ({ ...modeAReport, mode: 'mode-b-reopen-stream' as const }));
    const runModeCMock = vi.fn(async () => modeCReport);

    const factory = () =>
      ({
        measure: vi.fn(async (opts) =>
          buildFakeReport({
            profile: opts.performanceProfile ?? 'balanced',
            audioContext: opts.audioContext,
            appliedHint: opts.appliedLatencyHint ?? 'balanced',
            avgMs: opts.performanceProfile === 'low-latency' ? 76.123456 : 75.43219,
            baseLatencyMs: 10,
            outputLatencyMs: opts.performanceProfile === 'low-latency' ? 32 : 42,
            captureLatencyMs: 10,
            ctxSampleRate: 44100,
            trackSampleRate: 48000,
            stabilizationRequestedMs: opts.stabilizationWindowMs,
          })
        ),
        runModeAStableContextAndStream: runModeAMock,
        runModeBReopenMediaStream: runModeBMock,
        runModeCRebuildAudioContextKeepStream: runModeCMock,
        abort: vi.fn(),
        dispose: vi.fn(),
        isActive: () => false,
      }) as unknown as PhysicalLoopbackLatencyTester;

    render(
      React.createElement(ConnectionDiagnosticDialog, {
        open: true,
        diagnostics: createMockDiagnostics(),
        onClose: vi.fn(),
        onRefresh: vi.fn(),
        onConnectAudioDevice: vi.fn(),
        getMainAudioContext: () => mainCtxA,
        onPrepareLoopbackProfile: onPrepare,
        physicalLoopbackTesterFactory: factory,
      })
    );

    // Run A -> B comparison
    fireEvent.click(screen.getByTestId('physical-loopback-compare-ab-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('physical-loopback-comparison-status').textContent).toBe('COMPARACIÓN VÁLIDA');
    });

    // Block D preserves both API latencies, capture sampleRate mismatch, and identical baseLatency observation
    expect(screen.getByTestId('compare-balanced-baselatency').textContent).toBe('10.00 ms');
    expect(screen.getByTestId('compare-lowlatency-baselatency').textContent).toBe('10.00 ms');
    expect(screen.getByTestId('compare-balanced-outputlatency').textContent).toContain('42.00 ms');
    expect(screen.getByTestId('compare-lowlatency-outputlatency').textContent).toContain('32.00 ms');
    expect(screen.getByTestId('compare-balanced-capture-rate').textContent).toContain('48000 Hz (DESAJUSTE)');
    expect(screen.getByTestId('compare-identical-baselatency-note').textContent).toContain('10.00 ms');
    expect(screen.getByTestId('physical-loopback-track-sample-rate').textContent).toBe('48000 Hz');

    // Run Mode A and Mode C
    fireEvent.click(screen.getByTestId('physical-loopback-mode-a-btn'));
    await waitFor(() => {
      expect(runModeAMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('experiment-overall-avg-ms').textContent).toBe('75.44 ms');

    fireEvent.click(screen.getByTestId('physical-loopback-mode-c-btn'));
    await waitFor(() => {
      expect(runModeCMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('experiment-limitation-box').textContent).toContain('El track finalizó');

    // Export / Copy JSON keeps exact unrounded floats, trials, rounds, stabilization, and Mode C limitation
    fireEvent.click(screen.getByTestId('physical-loopback-copy-json-btn'));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    const exported = JSON.parse(writeTextMock.mock.calls[0][0] as string);
    expect(exported.schemaVersion).toBe('case-physical-loopback-diag-v5');
    expect(exported.abComparison.balanced.measurement.averageRoundTripMs).toBe(75.43219);
    expect(exported.abComparison.lowLatency.measurement.averageRoundTripMs).toBe(76.123456);
    expect(exported.abComparison.identicalBaseLatencyObserved).toBe(true);
    expect(exported.experiments.modeAStable.overallAverageMs).toBeCloseTo(75.4355233333, 8);
    expect(exported.experiments.modeCRebuildContext.limitationDetected).toBe(true);
  });
});
