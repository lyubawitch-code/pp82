import React from 'react';
import {
  type DiagnosticExperimentMode,
  type DiagnosticExperimentReport,
  getLogicalAudioContextId,
  type PhysicalLoopbackProgress,
  type PhysicalLoopbackReport,
  type PhysicalLoopbackStatus,
  PhysicalLoopbackLatencyTester,
} from '../../audio/PhysicalLoopbackLatencyTester';
import type { ConnectionDiagnosticsSnapshot } from '../../engine/AudioEngine';
import { resolvePerformanceProfile, type PerformanceProfileId } from '../../engine/PerformanceProfile';

export interface PreparedLoopbackProfileResult {
  audioContext: AudioContext | null;
  diagnostics: ConnectionDiagnosticsSnapshot;
}

export interface PhysicalLoopbackSafetyCheck {
  safe: boolean;
  reasons: string[];
}

export interface PhysicalLoopbackLatencyPanelProps {
  diagnostics: ConnectionDiagnosticsSnapshot;
  isTransportBusy?: boolean;
  onDisableExternalSoftwareMonitoring?: () => void;
  getMainAudioContext?: () => Promise<AudioContext | null> | AudioContext | null;
  onPrepareLoopbackProfile?: (
    profile: 'balanced' | 'low-latency'
  ) => Promise<PreparedLoopbackProfileResult>;
  onCheckPhysicalLoopbackSafety?: () => PhysicalLoopbackSafetyCheck;
  testerFactory?: () => PhysicalLoopbackLatencyTester;
}

export interface PhysicalLoopbackDiagnosticExportPayload {
  schemaVersion: 'case-physical-loopback-diag-v5';
  exportedAtIso: string;
  environment: ConnectionDiagnosticsSnapshot['environment'];
  machineId: string;
  machineName: string;
  sessionSampleRateHz: number;
  deviceSampleRateHz: number;
  activeRun: PhysicalLoopbackReport | null;
  abComparison: {
    balanced: PhysicalLoopbackReport | null;
    lowLatency: PhysicalLoopbackReport | null;
    evaluationState: 'unmeasured' | 'partial' | 'invalid' | 'valid';
    evaluationMessage: string;
    identicalBaseLatencyObserved: boolean;
  };
  experiments: {
    modeAStable: DiagnosticExperimentReport | null;
    modeBReopenStream: DiagnosticExperimentReport | null;
    modeCRebuildContext: DiagnosticExperimentReport | null;
  };
}

export function buildPhysicalLoopbackExportPayload(args: {
  diagnostics: ConnectionDiagnosticsSnapshot;
  activeRun: PhysicalLoopbackReport | null;
  balancedReport: PhysicalLoopbackReport | null;
  lowLatencyReport: PhysicalLoopbackReport | null;
  evaluationState: 'unmeasured' | 'partial' | 'invalid' | 'valid';
  evaluationMessage: string;
  identicalBaseLatencyObserved: boolean;
  modeAReport: DiagnosticExperimentReport | null;
  modeBReport: DiagnosticExperimentReport | null;
  modeCReport: DiagnosticExperimentReport | null;
}): PhysicalLoopbackDiagnosticExportPayload {
  return {
    schemaVersion: 'case-physical-loopback-diag-v5',
    exportedAtIso: new Date().toISOString(),
    environment: args.diagnostics.environment,
    machineId: args.diagnostics.machineId,
    machineName: args.diagnostics.machineName,
    sessionSampleRateHz: args.diagnostics.audioEngine.projectSampleRate,
    deviceSampleRateHz: args.diagnostics.audioEngine.deviceSampleRate,
    activeRun: args.activeRun,
    abComparison: {
      balanced: args.balancedReport,
      lowLatency: args.lowLatencyReport,
      evaluationState: args.evaluationState,
      evaluationMessage: args.evaluationMessage,
      identicalBaseLatencyObserved: args.identicalBaseLatencyObserved,
    },
    experiments: {
      modeAStable: args.modeAReport,
      modeBReopenStream: args.modeBReport,
      modeCRebuildContext: args.modeCReport,
    },
  };
}

function pickPreferredAudioBoxOrFirst<T extends { deviceId: string; label: string }>(
  devices: readonly T[],
  fallbackId = 'default'
): T | undefined {
  const audioBox = devices.find(
    (d) => d.deviceId !== 'default' && /audiobox|presonus/i.test(d.label)
  );
  if (audioBox) return audioBox;
  const nonDefault = devices.find((d) => d.deviceId !== 'default' && d.deviceId !== '');
  if (nonDefault) return nonDefault;
  return devices.find((d) => d.deviceId === fallbackId) ?? devices[0];
}

function getStatusPillStyle(status: PhysicalLoopbackStatus): {
  bg: string;
  ink: string;
  border: string;
} {
  switch (status) {
    case 'MEDICIÓN COMPLETADA':
      return {
        bg: 'var(--case-ok)',
        ink: 'var(--case-ok-ink)',
        border: 'var(--case-ok)',
      };
    case 'MEDICIÓN INVÁLIDA':
      return {
        bg: 'var(--case-danger)',
        ink: 'var(--case-danger-ink)',
        border: 'var(--case-danger)',
      };
    case 'MIDIENDO':
    case 'LISTO PARA MEDIR':
      return {
        bg: 'var(--case-accent-2)',
        ink: 'var(--case-accent-2-ink)',
        border: 'var(--case-accent-2)',
      };
    case 'SIN CONEXIÓN':
    default:
      return {
        bg: 'var(--case-panel)',
        ink: 'var(--case-ink-muted)',
        border: 'var(--case-border-muted)',
      };
  }
}

function formatProfileLabel(profile: PerformanceProfileId): string {
  return resolvePerformanceProfile(profile).label;
}

function extractEngineStreamInventory(
  diag: ConnectionDiagnosticsSnapshot,
  selectedInputDeviceId: string
): {
  engineOpenStreamIds: string[];
  engineStreamsForSelectedDeviceCount: number;
} {
  const audit = diag.inputRoutingAudit;
  if (!audit) {
    const connectedInputs = diag.detectedInputs.filter((d) => d.connected && !d.isVirtual);
    const sameDevice = connectedInputs.filter(
      (d) =>
        d.deviceId === selectedInputDeviceId ||
        (selectedInputDeviceId === 'default' && connectedInputs.length > 0)
    );
    return {
      engineOpenStreamIds: connectedInputs.map((d) => `connected:${d.deviceId}`),
      engineStreamsForSelectedDeviceCount: sameDevice.length,
    };
  }
  const engineOpenStreamIds = audit.distinctStreamIdsInUse ?? [];
  const matchingStreamIds = new Set<string>();
  for (const ch of audit.channels) {
    if (!ch.streamId || ch.streamId === 'virtual:test-synth') continue;
    if (
      ch.configuredDeviceId === selectedInputDeviceId ||
      ch.effectiveDeviceId === selectedInputDeviceId ||
      selectedInputDeviceId === 'default' ||
      ch.effectiveDeviceId === 'default'
    ) {
      matchingStreamIds.add(ch.streamId);
    }
  }
  return {
    engineOpenStreamIds,
    engineStreamsForSelectedDeviceCount: matchingStreamIds.size,
  };
}

function buildInvalidComparisonReport(args: {
  profile: 'balanced' | 'low-latency';
  experimentMode: PhysicalLoopbackReport['experimentMode'];
  diag: ConnectionDiagnosticsSnapshot;
  audioContext?: AudioContext | null;
  inputDeviceId: string;
  inputDeviceLabel: string;
  inputChannelIndex: number;
  outputDeviceId: string;
  outputDeviceLabel: string;
  sampleRate: number;
  stabilizationRequestedMs: number;
  error: string;
}): PhysicalLoopbackReport {
  const lb = args.diag.audioEngine.latencyBreakdown;
  const outputSinkApplied = args.diag.audioEngine.outputSinkApplied ?? true;
  const streamInv = extractEngineStreamInventory(args.diag, args.inputDeviceId);
  return {
    reportId: `invalid-${args.experimentMode}-${Date.now()}`,
    status: 'MEDICIÓN INVÁLIDA',
    measuredAtIso: new Date().toISOString(),
    experimentMode: args.experimentMode,
    audioContextOrigin: 'principal',
    usedTemporaryAudioContext: false,
    audioContextLogicalId: getLogicalAudioContextId(args.audioContext),
    performanceProfile: args.profile,
    requestedLatencyHint: lb.requestedLatencyHint,
    appliedLatencyHint: lb.appliedLatencyHint,
    audioBackend: args.diag.audioEngine.backend,
    workletQuantumFrames:
      args.diag.audioEngine.backend === 'scriptprocessor-fallback' ? 256 : 128,
    contextState: args.diag.audioEngine.contextState,
    inputDeviceId: args.inputDeviceId,
    inputDeviceLabel: args.inputDeviceLabel,
    inputChannelIndex: args.inputChannelIndex,
    outputDeviceId: args.outputDeviceId,
    outputDeviceLabel: args.outputDeviceLabel,
    outputChannelIndex: 0,
    outputSinkApplied,
    outputSinkWarning: args.diag.audioEngine.outputSinkWarning ?? null,
    outputDeviceInfo: {
      requestedOutputDeviceId: args.outputDeviceId,
      requestedOutputDeviceLabel: args.outputDeviceLabel,
      availableOutputDevicesCount: args.diag.detectedOutputs.length,
      usingDefaultSystemOutput: args.outputDeviceId === 'default' || !outputSinkApplied,
      outputSinkApplied,
      outputSinkWarning: args.diag.audioEngine.outputSinkWarning ?? null,
    },
    inputStreamInfo: {
      selectedInputDeviceId: args.inputDeviceId,
      selectedInputDeviceLabel: args.inputDeviceLabel,
      inputChannelIndex: args.inputChannelIndex,
      streamId: null,
      trackId: null,
      trackLabel: null,
      trackReadyState: 'unknown',
      channelCount: null,
      reportedSampleRate: null,
      reportedLatencyMs: null,
    },
    concurrentStreams: {
      verifiableByBrowser: true,
      engineOpenStreamIds: streamInv.engineOpenStreamIds,
      engineStreamsForSelectedDeviceCount: streamInv.engineStreamsForSelectedDeviceCount,
      sameDeviceEngineStreamDetected: streamInv.engineStreamsForSelectedDeviceCount > 0,
      diagnosticStreamsOpen: 0,
      totalObservableStreamsInTab: streamInv.engineOpenStreamIds.length,
      note: 'No se abrió stream diagnóstico debido a condición inválida o bloqueada.',
    },
    stabilization: {
      requestedMs: args.stabilizationRequestedMs,
      effectiveElapsedMs: 0,
      confirmed: false,
      audioContextState: args.diag.audioEngine.contextState,
      trackReadyState: 'unknown',
      discardedSamples: 0,
      blocksProcessed: 0,
      hadInputSignalBus: false,
      inputChannelCount: 0,
      firstTrialStartIso: null,
      note: args.error,
    },
    sampleRate: args.sampleRate,
    executionMode:
      args.diag.audioEngine.backend === 'scriptprocessor-fallback'
        ? 'scriptprocessor-fallback'
        : 'audioworklet',
    averageCorrelation: null,
    apiEstimate: {
      baseLatencyMs: lb.baseLatencyKnown ? lb.baseLatencyMs : null,
      outputLatencyMs:
        lb.outputLatencySource !== 'unavailable' ? lb.reportedOutputLatencyMs : null,
      outputLatencySource: lb.outputLatencySource,
      captureLatencyMs: lb.reportedCaptureLatencyKnown ? lb.reportedCaptureLatencyMs : null,
      reportedInputSampleRate: null,
      reportedAudioContextSampleRate: args.sampleRate,
      sampleRateMismatch: false,
    },
    measurement: null,
    warnings: [],
    error: args.error,
  };
}

function formatMsOrStatus(
  value: number | null | undefined,
  reportPresent: boolean,
  unavailableLabel = 'No disponible'
): string {
  if (!reportPresent) return 'Sin medir';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `${value.toFixed(2)} ms`;
  }
  return unavailableLabel;
}

export const PhysicalLoopbackLatencyPanel: React.FC<PhysicalLoopbackLatencyPanelProps> = ({
  diagnostics,
  isTransportBusy = false,
  onDisableExternalSoftwareMonitoring,
  getMainAudioContext,
  onPrepareLoopbackProfile,
  onCheckPhysicalLoopbackSafety,
  testerFactory,
}) => {
  const physicalInputs = React.useMemo(
    () => diagnostics.detectedInputs.filter((d) => !d.isVirtual),
    [diagnostics.detectedInputs]
  );
  const outputs = diagnostics.detectedOutputs;

  const preferredInput = React.useMemo(
    () => pickPreferredAudioBoxOrFirst(physicalInputs),
    [physicalInputs]
  );

  const [selectedInputId, setSelectedInputId] = React.useState<string>(
    () => preferredInput?.deviceId ?? 'default'
  );
  const [selectedInputChannel, setSelectedInputChannel] = React.useState<number>(0);
  const [outputGain, setOutputGain] = React.useState<number>(0.2);
  const [stabilizationWindowMs, setStabilizationWindowMs] = React.useState<number>(500);

  const [progress, setProgress] = React.useState<PhysicalLoopbackProgress | null>(null);
  const [isMeasuring, setIsMeasuring] = React.useState(false);
  const [activeRunLabel, setActiveRunLabel] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<PhysicalLoopbackReport | null>(null);
  const [balancedReport, setBalancedReport] = React.useState<PhysicalLoopbackReport | null>(null);
  const [lowLatencyReport, setLowLatencyReport] = React.useState<PhysicalLoopbackReport | null>(null);

  const [modeAReport, setModeAReport] = React.useState<DiagnosticExperimentReport | null>(null);
  const [modeBReport, setModeBReport] = React.useState<DiagnosticExperimentReport | null>(null);
  const [modeCReport, setModeCReport] = React.useState<DiagnosticExperimentReport | null>(null);
  const [activeExperimentTab, setActiveExperimentTab] =
    React.useState<DiagnosticExperimentMode>('mode-a-stable');
  const [exportStatusNote, setExportStatusNote] = React.useState<string | null>(null);

  const testerRef = React.useRef<PhysicalLoopbackLatencyTester | null>(null);
  const mountedRef = React.useRef(true);
  const comparisonCancelledRef = React.useRef(false);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      comparisonCancelledRef.current = true;
      testerRef.current?.dispose();
      testerRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    if (
      physicalInputs.length > 0 &&
      !physicalInputs.some((d) => d.deviceId === selectedInputId)
    ) {
      setSelectedInputId(preferredInput?.deviceId ?? physicalInputs[0].deviceId);
    }
  }, [physicalInputs, preferredInput, selectedInputId]);

  const canAttemptConnection =
    diagnostics.environment.mediaDevicesAvailable &&
    diagnostics.environment.permissionState !== 'denied' &&
    physicalInputs.length > 0;

  const activeMonitorChannels = React.useMemo(
    () => diagnostics.channels.filter((ch) => ch.monitorEnabled),
    [diagnostics.channels]
  );

  const transportState = diagnostics.audioEngine.transportState ?? 'STOP';
  const transportBlocked = isTransportBusy || transportState !== 'STOP';
  const auxLoopbackBlocked = Boolean(diagnostics.audioEngine.auxLoopbackActive);
  const monitorBlocked = activeMonitorChannels.length > 0;
  const rebuildPending = diagnostics.audioEngine.latencyBreakdown.latencyHintRebuildPending;

  const safetyReasons = React.useMemo(() => {
    const reasons: string[] = [];
    if (transportBlocked) {
      reasons.push(
        `Transporte activo o fuera de STOP (estado: ${transportState}). Detené el transporte completamente antes de medir.`
      );
    }
    if (monitorBlocked) {
      reasons.push(
        `MON ON detectado en C.A.S.E. (CH ${activeMonitorChannels.map((c) => c.channelNumber).join(', ')}): todos los canales deben tener MON OFF.`
      );
    }
    if (auxLoopbackBlocked) {
      reasons.push('AUX Loopback interno activo: desactivalo antes de iniciar la medición física.');
    }
    if (rebuildPending) {
      reasons.push('Reconstrucción pendiente del AudioContext principal en curso.');
    }
    return reasons;
  }, [
    activeMonitorChannels,
    auxLoopbackBlocked,
    monitorBlocked,
    rebuildPending,
    transportBlocked,
    transportState,
  ]);

  const isSafetyBlocked = safetyReasons.length > 0;

  const status: PhysicalLoopbackStatus = React.useMemo(() => {
    if (isMeasuring) return 'MIDIENDO';
    if (!canAttemptConnection) return 'SIN CONEXIÓN';
    if (report) return report.status;
    return 'LISTO PARA MEDIR';
  }, [canAttemptConnection, isMeasuring, report]);

  const selectedInputObj =
    physicalInputs.find((d) => d.deviceId === selectedInputId) ?? preferredInput;

  const activeOutputId = diagnostics.audioEngine.selectedOutputDeviceId ?? 'default';
  const selectedOutputObj = outputs.find((d) => d.deviceId === activeOutputId);

  const resolvedInputLabel =
    selectedInputObj?.profileName ??
    selectedInputObj?.label ??
    'Entrada predeterminada del navegador';
  const resolvedOutputLabel =
    selectedOutputObj?.label ??
    (activeOutputId !== 'default'
      ? activeOutputId
      : 'Salida predeterminada del sistema / navegador');

  const evaluateLiveSafety = (): PhysicalLoopbackSafetyCheck => {
    if (onCheckPhysicalLoopbackSafety) {
      return onCheckPhysicalLoopbackSafety();
    }
    return {
      safe: safetyReasons.length === 0,
      reasons: safetyReasons,
    };
  };

  const buildSharedMeasureOptions = (args: {
    audioContext: AudioContext;
    diagSnapshot: ConnectionDiagnosticsSnapshot;
    experimentMode: PhysicalLoopbackReport['experimentMode'];
  }) => {
    const lb = args.diagSnapshot.audioEngine.latencyBreakdown;
    const devId = args.diagSnapshot.audioEngine.selectedOutputDeviceId ?? activeOutputId;
    const outObj = args.diagSnapshot.detectedOutputs.find((d) => d.deviceId === devId);
    const outLabel =
      outObj?.label ??
      (devId !== 'default' ? devId : 'Salida predeterminada del sistema / navegador');
    const resolvedInputId = selectedInputObj?.deviceId ?? selectedInputId;
    const streamInv = extractEngineStreamInventory(args.diagSnapshot, resolvedInputId);

    return {
      audioContext: args.audioContext,
      experimentMode: args.experimentMode,
      performanceProfile: args.diagSnapshot.audioEngine.performanceProfile,
      requestedLatencyHint: lb.requestedLatencyHint,
      appliedLatencyHint: lb.appliedLatencyHint,
      audioBackend: args.diagSnapshot.audioEngine.backend,
      inputDeviceId: resolvedInputId,
      inputDeviceLabel: resolvedInputLabel,
      inputChannelIndex: selectedInputChannel,
      outputDeviceId: devId,
      outputDeviceLabel: outLabel,
      availableOutputDevicesCount: args.diagSnapshot.detectedOutputs.length,
      outputChannelIndex: 0,
      outputSinkApplied: args.diagSnapshot.audioEngine.outputSinkApplied,
      outputSinkWarning: args.diagSnapshot.audioEngine.outputSinkWarning,
      engineOpenStreamIds: streamInv.engineOpenStreamIds,
      engineStreamsForSelectedDeviceCount: streamInv.engineStreamsForSelectedDeviceCount,
      trialCount: 5,
      outputGain,
      stabilizationWindowMs,
      safetyCheck: () => {
        const res = evaluateLiveSafety();
        return { safe: res.safe, reason: res.reasons[0] };
      },
      onProgress: (p: PhysicalLoopbackProgress) => {
        if (mountedRef.current) {
          setProgress(p);
        }
      },
    };
  };

  const runSinglePassOnContext = async (args: {
    audioContext: AudioContext;
    diagSnapshot: ConnectionDiagnosticsSnapshot;
    label: string;
    experimentMode: PhysicalLoopbackReport['experimentMode'];
  }): Promise<PhysicalLoopbackReport> => {
    const tester = testerFactory ? testerFactory() : new PhysicalLoopbackLatencyTester();
    testerRef.current?.dispose();
    testerRef.current = tester;

    if (mountedRef.current) {
      setActiveRunLabel(args.label);
      setProgress({
        phase: 'initializing',
        completedTrials: 0,
        totalTrials: 5,
        currentTrialIndex: 0,
        stabilizationTargetMs: stabilizationWindowMs,
      });
    }

    return tester.measure(buildSharedMeasureOptions(args));
  };

  const handleStartActiveMeasurement = async () => {
    if (isMeasuring || !canAttemptConnection || isSafetyBlocked) {
      return;
    }

    const activeProfile =
      diagnostics.audioEngine.performanceProfile === 'low-latency' ? 'low-latency' : 'balanced';

    const liveSafety = evaluateLiveSafety();
    if (!liveSafety.safe) {
      setReport(
        buildInvalidComparisonReport({
          profile: activeProfile,
          experimentMode: 'single',
          diag: diagnostics,
          inputDeviceId: selectedInputObj?.deviceId ?? selectedInputId,
          inputDeviceLabel: resolvedInputLabel,
          inputChannelIndex: selectedInputChannel,
          outputDeviceId: activeOutputId,
          outputDeviceLabel: resolvedOutputLabel,
          sampleRate: diagnostics.audioEngine.deviceSampleRate,
          stabilizationRequestedMs: stabilizationWindowMs,
          error: liveSafety.reasons.join(' '),
        })
      );
      return;
    }

    comparisonCancelledRef.current = false;
    setIsMeasuring(true);
    setReport(null);

    try {
      const mainCtx = getMainAudioContext ? await getMainAudioContext() : null;
      if (!mainCtx || (mainCtx.state as string) === 'closed') {
        if (mountedRef.current) {
          setReport(
            buildInvalidComparisonReport({
              profile: activeProfile,
              experimentMode: 'single',
              diag: diagnostics,
              inputDeviceId: selectedInputObj?.deviceId ?? selectedInputId,
              inputDeviceLabel: resolvedInputLabel,
              inputChannelIndex: selectedInputChannel,
              outputDeviceId: activeOutputId,
              outputDeviceLabel: resolvedOutputLabel,
              sampleRate: diagnostics.audioEngine.deviceSampleRate,
              stabilizationRequestedMs: stabilizationWindowMs,
              error:
                'El AudioContext principal de C.A.S.E. no está disponible. No se creará ningún AudioContext temporal.',
            })
          );
        }
        return;
      }

      const result = await runSinglePassOnContext({
        audioContext: mainCtx,
        diagSnapshot: diagnostics,
        experimentMode: 'single',
        label: `Perfil activo (${formatProfileLabel(diagnostics.audioEngine.performanceProfile)})`,
      });

      if (mountedRef.current) {
        setReport(result);
        if (result.performanceProfile === 'balanced') {
          setBalancedReport(result);
        } else if (result.performanceProfile === 'low-latency') {
          setLowLatencyReport(result);
        }
      }
    } finally {
      if (mountedRef.current) {
        setIsMeasuring(false);
        setActiveRunLabel(null);
      }
    }
  };

  const executeProfileTrial = async (
    targetProfile: 'balanced' | 'low-latency'
  ): Promise<PhysicalLoopbackReport | null> => {
    const expectedHint: AudioContextLatencyCategory =
      targetProfile === 'low-latency' ? 'interactive' : 'balanced';
    const experimentMode: PhysicalLoopbackReport['experimentMode'] =
      targetProfile === 'balanced' ? 'profile-a' : 'profile-b';

    const liveSafety = evaluateLiveSafety();
    if (!liveSafety.safe) {
      const blockedReport = buildInvalidComparisonReport({
        profile: targetProfile,
        experimentMode,
        diag: diagnostics,
        inputDeviceId: selectedInputObj?.deviceId ?? selectedInputId,
        inputDeviceLabel: resolvedInputLabel,
        inputChannelIndex: selectedInputChannel,
        outputDeviceId: activeOutputId,
        outputDeviceLabel: resolvedOutputLabel,
        sampleRate: diagnostics.audioEngine.deviceSampleRate,
        stabilizationRequestedMs: stabilizationWindowMs,
        error: liveSafety.reasons.join(' '),
      });
      if (mountedRef.current) {
        setReport(blockedReport);
        if (targetProfile === 'balanced') setBalancedReport(blockedReport);
        else setLowLatencyReport(blockedReport);
      }
      return blockedReport;
    }

    if (!onPrepareLoopbackProfile) {
      const missingPrep = buildInvalidComparisonReport({
        profile: targetProfile,
        experimentMode,
        diag: diagnostics,
        inputDeviceId: selectedInputObj?.deviceId ?? selectedInputId,
        inputDeviceLabel: resolvedInputLabel,
        inputChannelIndex: selectedInputChannel,
        outputDeviceId: activeOutputId,
        outputDeviceLabel: resolvedOutputLabel,
        sampleRate: diagnostics.audioEngine.deviceSampleRate,
        stabilizationRequestedMs: stabilizationWindowMs,
        error:
          'No está conectado el controlador del motor principal para cambiar y verificar el perfil antes de medir.',
      });
      if (mountedRef.current) {
        setReport(missingPrep);
        if (targetProfile === 'balanced') setBalancedReport(missingPrep);
        else setLowLatencyReport(missingPrep);
      }
      return missingPrep;
    }

    if (mountedRef.current) {
      setActiveRunLabel(
        `Preparando ${targetProfile === 'balanced' ? 'Prueba A (BALANCED)' : 'Prueba B (LOW LATENCY)'}...`
      );
    }

    const prepared = await onPrepareLoopbackProfile(targetProfile);
    if (comparisonCancelledRef.current || !mountedRef.current) return null;

    const freshDiag = prepared.diagnostics;
    const lb = freshDiag.audioEngine.latencyBreakdown;
    const effectiveRate = prepared.audioContext?.sampleRate || freshDiag.audioEngine.deviceSampleRate;

    if (
      !prepared.audioContext ||
      (prepared.audioContext.state as string) === 'closed' ||
      freshDiag.audioEngine.backend === 'uninitialized'
    ) {
      const invalidBackendReport = buildInvalidComparisonReport({
        profile: targetProfile,
        experimentMode,
        diag: freshDiag,
        audioContext: prepared.audioContext,
        inputDeviceId: selectedInputObj?.deviceId ?? selectedInputId,
        inputDeviceLabel: resolvedInputLabel,
        inputChannelIndex: selectedInputChannel,
        outputDeviceId: freshDiag.audioEngine.selectedOutputDeviceId ?? activeOutputId,
        outputDeviceLabel: resolvedOutputLabel,
        sampleRate: effectiveRate,
        stabilizationRequestedMs: stabilizationWindowMs,
        error: `El backend del motor principal no quedó inicializado para ${formatProfileLabel(targetProfile)} (estado=${freshDiag.audioEngine.backend}).`,
      });
      setReport(invalidBackendReport);
      if (targetProfile === 'balanced') setBalancedReport(invalidBackendReport);
      else setLowLatencyReport(invalidBackendReport);
      return invalidBackendReport;
    }

    if (lb.latencyHintRebuildPending || lb.appliedLatencyHint !== expectedHint) {
      const invalidHintReport = buildInvalidComparisonReport({
        profile: targetProfile,
        experimentMode,
        diag: freshDiag,
        audioContext: prepared.audioContext,
        inputDeviceId: selectedInputObj?.deviceId ?? selectedInputId,
        inputDeviceLabel: resolvedInputLabel,
        inputChannelIndex: selectedInputChannel,
        outputDeviceId: freshDiag.audioEngine.selectedOutputDeviceId ?? activeOutputId,
        outputDeviceLabel: resolvedOutputLabel,
        sampleRate: effectiveRate,
        stabilizationRequestedMs: stabilizationWindowMs,
        error: `El perfil ${formatProfileLabel(targetProfile)} no se aplicó realmente en el AudioContext principal (solicitado='${expectedHint}', aplicado='${lb.appliedLatencyHint ?? 'null'}', rebuildPending=${String(lb.latencyHintRebuildPending)}). Comparación no válida.`,
      });
      setReport(invalidHintReport);
      if (targetProfile === 'balanced') setBalancedReport(invalidHintReport);
      else setLowLatencyReport(invalidHintReport);
      return invalidHintReport;
    }

    const result = await runSinglePassOnContext({
      audioContext: prepared.audioContext,
      diagSnapshot: freshDiag,
      experimentMode,
      label:
        targetProfile === 'balanced' ? 'Prueba A — BALANCED' : 'Prueba B — LOW LATENCY',
    });

    if (mountedRef.current) {
      setReport(result);
      if (targetProfile === 'balanced') setBalancedReport(result);
      else setLowLatencyReport(result);
    }
    return result;
  };

  const handleRunProfileTrial = async (targetProfile: 'balanced' | 'low-latency') => {
    if (isMeasuring || !canAttemptConnection || isSafetyBlocked) return;
    comparisonCancelledRef.current = false;
    setIsMeasuring(true);
    setReport(null);
    try {
      await executeProfileTrial(targetProfile);
    } finally {
      if (mountedRef.current) {
        setIsMeasuring(false);
        setActiveRunLabel(null);
      }
    }
  };

  const handleRunBalancedVsLowComparison = async () => {
    if (isMeasuring || !canAttemptConnection || isSafetyBlocked) return;
    comparisonCancelledRef.current = false;
    setIsMeasuring(true);
    setReport(null);
    setBalancedReport(null);
    setLowLatencyReport(null);
    try {
      const resA = await executeProfileTrial('balanced');
      if (!resA || comparisonCancelledRef.current || !mountedRef.current) return;

      testerRef.current?.dispose();
      testerRef.current = null;

      await executeProfileTrial('low-latency');
    } finally {
      if (mountedRef.current) {
        setIsMeasuring(false);
        setActiveRunLabel(null);
      }
    }
  };

  const handleRunExperimentMode = async (mode: DiagnosticExperimentMode) => {
    if (isMeasuring || !canAttemptConnection || isSafetyBlocked) return;
    comparisonCancelledRef.current = false;
    setIsMeasuring(true);
    setActiveExperimentTab(mode);
    setExportStatusNote(null);

    try {
      const mainCtx = getMainAudioContext ? await getMainAudioContext() : null;
      if (!mainCtx || (mainCtx.state as string) === 'closed') {
        const failedExp: DiagnosticExperimentReport = {
          experimentId: `exp-no-ctx-${Date.now()}`,
          mode,
          title: `Experimento ${mode}`,
          startedAtIso: new Date().toISOString(),
          completedAtIso: new Date().toISOString(),
          status: 'INVÁLIDO',
          rounds: [],
          sameAudioContextAcrossRounds: false,
          sameStreamAcrossRounds: false,
          sameNodesAcrossRounds: false,
          distinctAudioContextIds: [],
          distinctStreamIds: [],
          roundAveragesMs: [],
          overallAverageMs: null,
          minRoundAverageMs: null,
          maxRoundAverageMs: null,
          interRoundSpreadMs: null,
          interRoundStdDevMs: null,
          validRounds: 0,
          totalRounds: mode === 'mode-c-rebuild-context' ? 2 : 3,
          concurrentStreams: {
            verifiableByBrowser: false,
            engineOpenStreamIds: [],
            engineStreamsForSelectedDeviceCount: 0,
            sameDeviceEngineStreamDetected: false,
            diagnosticStreamsOpen: 0,
            totalObservableStreamsInTab: 0,
            note: 'AudioContext principal no disponible.',
          },
          limitationDetected: false,
          limitationReason: null,
          alternativeMethodProposal: null,
          warnings: [],
          error:
            'El AudioContext principal de C.A.S.E. no está disponible. No se creará ningún AudioContext temporal.',
        };
        if (mountedRef.current) {
          if (mode === 'mode-a-stable') setModeAReport(failedExp);
          else if (mode === 'mode-b-reopen-stream') setModeBReport(failedExp);
          else setModeCReport(failedExp);
        }
        return;
      }

      const tester = testerFactory ? testerFactory() : new PhysicalLoopbackLatencyTester();
      testerRef.current?.dispose();
      testerRef.current = tester;

      const baseOpts = buildSharedMeasureOptions({
        audioContext: mainCtx,
        diagSnapshot: diagnostics,
        experimentMode: mode,
      });

      if (mode === 'mode-a-stable') {
        setActiveRunLabel('Modo A: 3 rondas con AudioContext y MediaStream fijos');
        const exp = await tester.runModeAStableContextAndStream({
          ...baseOpts,
          interRoundPauseMs: 1000,
          roundCount: 3,
        });
        if (mountedRef.current) {
          setModeAReport(exp);
          const lastValid = [...exp.rounds].reverse().find((r) => r.report.measurement?.valid);
          if (lastValid) setReport(lastValid.report);
        }
      } else if (mode === 'mode-b-reopen-stream') {
        setActiveRunLabel('Modo B: 3 rondas reabriendo solo MediaStream');
        const exp = await tester.runModeBReopenMediaStream({
          ...baseOpts,
          interRoundPauseMs: 400,
          roundCount: 3,
        });
        if (mountedRef.current) {
          setModeBReport(exp);
          const lastValid = [...exp.rounds].reverse().find((r) => r.report.measurement?.valid);
          if (lastValid) setReport(lastValid.report);
        }
      } else {
        setActiveRunLabel('Modo C: Reconstruir AudioContext conservando MediaStream');
        const exp = await tester.runModeCRebuildAudioContextKeepStream({
          ...baseOpts,
          prepareAudioContextRebuild: onPrepareLoopbackProfile
            ? async (targetProfile) => {
                const prep = await onPrepareLoopbackProfile(targetProfile);
                const freshLb = prep.diagnostics.audioEngine.latencyBreakdown;
                const devId =
                  prep.diagnostics.audioEngine.selectedOutputDeviceId ?? activeOutputId;
                const outObj = prep.diagnostics.detectedOutputs.find(
                  (d) => d.deviceId === devId
                );
                return {
                  audioContext: prep.audioContext,
                  performanceProfile: prep.diagnostics.audioEngine.performanceProfile,
                  requestedLatencyHint: freshLb.requestedLatencyHint,
                  appliedLatencyHint: freshLb.appliedLatencyHint,
                  audioBackend: prep.diagnostics.audioEngine.backend,
                  latencyHintRebuildPending: freshLb.latencyHintRebuildPending,
                  outputDeviceId: devId,
                  outputDeviceLabel:
                    outObj?.label ??
                    (devId !== 'default'
                      ? devId
                      : 'Salida predeterminada del sistema / navegador'),
                  availableOutputDevicesCount: prep.diagnostics.detectedOutputs.length,
                  outputSinkApplied: prep.diagnostics.audioEngine.outputSinkApplied,
                  outputSinkWarning: prep.diagnostics.audioEngine.outputSinkWarning,
                };
              }
            : undefined,
        });
        if (mountedRef.current) {
          setModeCReport(exp);
          const lastRound = exp.rounds[exp.rounds.length - 1];
          if (lastRound) setReport(lastRound.report);
        }
      }
    } finally {
      if (mountedRef.current) {
        setIsMeasuring(false);
        setActiveRunLabel(null);
      }
    }
  };

  const handleCancelMeasurement = () => {
    comparisonCancelledRef.current = true;
    testerRef.current?.abort();
  };

  const pillStyle = getStatusPillStyle(status);
  const lbActive = diagnostics.audioEngine.latencyBreakdown;

  const identicalBaseLatencyObserved = Boolean(
    balancedReport &&
      lowLatencyReport &&
      balancedReport.apiEstimate.baseLatencyMs !== null &&
      lowLatencyReport.apiEstimate.baseLatencyMs !== null &&
      Math.abs(
        balancedReport.apiEstimate.baseLatencyMs - lowLatencyReport.apiEstimate.baseLatencyMs
      ) < 0.05
  );

  const comparisonEvaluation = React.useMemo(() => {
    if (!balancedReport && !lowLatencyReport) {
      return {
        state: 'unmeasured' as const,
        message:
          'Ejecutá Prueba A (BALANCED) y Prueba B (LOW LATENCY) para completar la comparación real sobre el AudioContext principal.',
      };
    }
    if (!balancedReport || !lowLatencyReport) {
      return {
        state: 'partial' as const,
        message:
          'Comparación incompleta: falta medir uno de los dos perfiles. No se completan valores no medidos.',
      };
    }
    const balancedHintOk = balancedReport.appliedLatencyHint === 'balanced';
    const lowHintOk = lowLatencyReport.appliedLatencyHint === 'interactive';
    const bothValid =
      balancedReport.status === 'MEDICIÓN COMPLETADA' &&
      lowLatencyReport.status === 'MEDICIÓN COMPLETADA' &&
      balancedReport.measurement?.valid &&
      lowLatencyReport.measurement?.valid;

    if (!balancedHintOk || !lowHintOk) {
      return {
        state: 'invalid' as const,
        message: `Comparación NO válida: los latencyHint registrados como aplicados fueron BALANCED='${balancedReport.appliedLatencyHint ?? 'null'}' y LOW LATENCY='${lowLatencyReport.appliedLatencyHint ?? 'null'}'.`,
      };
    }
    if (!bothValid) {
      return {
        state: 'invalid' as const,
        message:
          'Comparación NO válida: al menos una de las dos pruebas resultó inválida o fue cancelada.',
      };
    }
    const rtlA = balancedReport.measurement!.averageRoundTripMs!;
    const rtlB = lowLatencyReport.measurement!.averageRoundTripMs!;
    const deltaMs = rtlB - rtlA;
    return {
      state: 'valid' as const,
      message: `Comparación completada en AudioContext principal (${balancedReport.sampleRate} Hz): BALANCED = ${rtlA.toFixed(2)} ms · LOW LATENCY = ${rtlB.toFixed(2)} ms (diferencia LOW - BALANCED = ${deltaMs >= 0 ? '+' : ''}${deltaMs.toFixed(2)} ms).`,
    };
  }, [balancedReport, lowLatencyReport]);

  const hasAnyDataToExport = Boolean(
    report || balancedReport || lowLatencyReport || modeAReport || modeBReport || modeCReport
  );

  const buildCurrentExportJson = () => {
    const payload = buildPhysicalLoopbackExportPayload({
      diagnostics,
      activeRun: report,
      balancedReport,
      lowLatencyReport,
      evaluationState: comparisonEvaluation.state,
      evaluationMessage: comparisonEvaluation.message,
      identicalBaseLatencyObserved,
      modeAReport,
      modeBReport,
      modeCReport,
    });
    return JSON.stringify(payload, null, 2);
  };

  const handleDownloadExportJson = () => {
    try {
      const jsonText = buildCurrentExportJson();
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `case-loopback-diag-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatusNote('Archivo JSON descargado sin redondeos.');
      setTimeout(() => {
        if (mountedRef.current) setExportStatusNote(null);
      }, 2800);
    } catch {
      setExportStatusNote('No se pudo generar la descarga JSON en este entorno.');
    }
  };

  const handleCopyExportJson = async () => {
    try {
      const jsonText = buildCurrentExportJson();
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(jsonText);
        setExportStatusNote('JSON completo copiado al portapapeles.');
        setTimeout(() => {
          if (mountedRef.current) setExportStatusNote(null);
        }, 2800);
      } else {
        setExportStatusNote('Portapapeles no disponible en este navegador.');
      }
    } catch {
      setExportStatusNote('Error copiando JSON al portapapeles.');
    }
  };

  const displayedExperiment =
    activeExperimentTab === 'mode-a-stable'
      ? modeAReport
      : activeExperimentTab === 'mode-b-reopen-stream'
        ? modeBReport
        : modeCReport;

  const anyExperimentExists = Boolean(modeAReport || modeBReport || modeCReport);

  return (
    <section
      data-testid="physical-loopback-section"
      className="mt-3 case-panel p-3 flex flex-col gap-2.5 text-xs"
      aria-labelledby="physical-loopback-title"
    >
      {/* Header, Origin Badges & Exact State Badge */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 id="physical-loopback-title" className="text-xs font-display font-bold tracking-wide">
              MEDICIÓN FÍSICA DE LATENCIA
            </h3>
            <span
              data-testid="physical-loopback-origin-principal"
              style={{
                backgroundColor: 'var(--case-ok)',
                color: 'var(--case-ok-ink)',
                borderColor: 'var(--case-ok)',
              }}
              className="px-1.5 py-0.5 text-[9px] font-mono font-bold rounded-[2px] border"
            >
              AUDIOCONTEXT PRINCIPAL — MEDICIÓN REAL
            </span>
            <span
              data-testid="physical-loopback-origin-no-temp"
              style={{
                backgroundColor: 'var(--case-panel-2)',
                color: 'var(--case-ink-muted)',
                borderColor: 'var(--case-border-muted)',
              }}
              className="px-1.5 py-0.5 text-[9px] font-mono font-bold rounded-[2px] border"
            >
              AUDIOCONTEXT TEMPORAL — NO UTILIZADO
            </span>
          </div>
          <p style={{ color: 'var(--case-ink-muted)' }} className="text-[10.5px] font-mono">
            Instrumentación comparativa y aislamiento de variabilidad sobre el AudioContext principal (Main Out 1/L → Entrada 1 Mic/Line · 5 tomas · salida digital cero del capturador · sin alterar DSP ni rutas).
          </p>
        </div>
        <span
          data-testid="physical-loopback-status-badge"
          style={{
            backgroundColor: pillStyle.bg,
            color: pillStyle.ink,
            borderColor: pillStyle.border,
          }}
          className="px-2 py-0.5 text-[10px] font-mono font-bold rounded-[2px] border shrink-0"
        >
          {status}
        </span>
      </div>

      {/* Live Principal AudioContext Context Bar */}
      <div
        data-testid="physical-loopback-context-summary"
        style={{ borderColor: 'var(--case-border-muted)' }}
        className="case-panel-soft px-2.5 py-1.5 border font-mono text-[10px] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums"
      >
        <span>
          Perfil activo: <strong>{formatProfileLabel(diagnostics.audioEngine.performanceProfile)}</strong>
        </span>
        <span>
          latencyHint: solicitado <strong>{lbActive.requestedLatencyHint}</strong> · aplicado{' '}
          <strong>{lbActive.appliedLatencyHint ?? 'sin inicializar'}</strong>
          {lbActive.latencyHintRebuildPending ? ' (rebuild pendiente)' : ''}
        </span>
        <span>
          Backend: <strong>{diagnostics.audioEngine.backend}</strong> ({diagnostics.audioEngine.contextState})
        </span>
        <span>
          Frecuencia efectiva: <strong>{diagnostics.audioEngine.deviceSampleRate} Hz</strong>
        </span>
      </div>

      {/* Physical Connection & Safety Checklist */}
      <div
        style={{ borderColor: 'var(--case-border-muted)' }}
        className="case-panel-soft p-2.5 border flex flex-col gap-1 text-[10.5px]"
      >
        <div className="font-mono font-bold text-[10px] uppercase">
          Protocolo físico y seguridad anti-realimentación (PreSonus AudioBox GO)
        </div>
        <ol
          style={{ color: 'var(--case-ink-muted)' }}
          className="list-decimal pl-4 flex flex-col gap-0.5 font-mono text-[10px]"
        >
          <li>
            Conectá un cable mono TS de 6,35 mm desde <strong>Main Out 1/L</strong> hacia{' '}
            <strong>Entrada 1 (Mic/Line)</strong> de la AudioBox GO.
          </li>
          <li>
            Colocá la perilla física <strong>MIX</strong> de la AudioBox GO al{' '}
            <strong>100% en Playback</strong> y niveles <strong>GAIN / MAIN</strong> moderados (~30–40%).
          </li>
          <li>
            Mantené transporte en <strong>STOP</strong>, ninguna pista grabando/reproduciendo y{' '}
            <strong>MON OFF</strong> en todos los canales.
          </li>
          <li>
            El capturador corre con salida digital cero hacia ganancia 0 y descarta explícitamente las muestras de estabilización previa antes de emitir el primer chirp.
          </li>
        </ol>
      </div>

      {/* Safety Blocking Alert */}
      {isSafetyBlocked && (
        <div
          role="alert"
          data-testid="physical-loopback-safety-alert"
          style={{
            borderColor: 'var(--case-danger)',
            backgroundColor: 'var(--case-panel-2)',
          }}
          className="p-2 border rounded-[3px] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono"
        >
          <div style={{ color: 'var(--case-danger)' }} className="font-bold flex flex-col gap-0.5">
            {safetyReasons.map((reason) => (
              <span key={reason}>{reason}</span>
            ))}
          </div>
          {monitorBlocked && onDisableExternalSoftwareMonitoring && (
            <button
              type="button"
              data-testid="physical-loopback-mute-mon-btn"
              onClick={onDisableExternalSoftwareMonitoring}
              className="case-drawn-btn px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer"
            >
              Desactivar MON en C.A.S.E.
            </button>
          )}
        </div>
      )}

      {/* Device & Measurement Configuration Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 font-mono text-[10px]">
        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--case-ink-muted)' }}>DISPOSITIVO DE ENTRADA</span>
          <select
            aria-label="Dispositivo de entrada loopback"
            data-testid="physical-loopback-input-select"
            disabled={isMeasuring || physicalInputs.length === 0}
            value={selectedInputId}
            onChange={(e) => setSelectedInputId(e.target.value)}
            className="px-1.5 py-1 rounded-[2px] border border-[var(--case-border-muted)] bg-[var(--case-panel)] text-[10.5px]"
          >
            {physicalInputs.length > 0 ? (
              physicalInputs.map((dev) => (
                <option key={dev.deviceId} value={dev.deviceId}>
                  {dev.profileName ? `${dev.profileName} (${dev.label})` : dev.label}
                </option>
              ))
            ) : (
              <option value="default">Sin entrada detectada</option>
            )}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--case-ink-muted)' }}>CANAL FÍSICO ENTRADA</span>
          <select
            aria-label="Canal físico de entrada loopback"
            data-testid="physical-loopback-input-ch-select"
            disabled={isMeasuring}
            value={selectedInputChannel}
            onChange={(e) => setSelectedInputChannel(Number(e.target.value))}
            className="px-1.5 py-1 rounded-[2px] border border-[var(--case-border-muted)] bg-[var(--case-panel)] text-[10.5px]"
          >
            <option value={0}>Canal 1 (1 Mic/Line · Ch0)</option>
            <option value={1}>Canal 2 (2 Line/Inst · Ch1)</option>
          </select>
        </label>

        <div className="flex flex-col gap-1">
          <span style={{ color: 'var(--case-ink-muted)' }}>SALIDA DEL CONTEXTO PRINCIPAL</span>
          <div
            data-testid="physical-loopback-output-readonly"
            className="px-1.5 py-1 rounded-[2px] border border-[var(--case-border-muted)] bg-[var(--case-panel-2)] text-[10.5px] truncate"
            title={resolvedOutputLabel}
          >
            {resolvedOutputLabel}
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--case-ink-muted)' }}>NIVEL DE IMPULSO</span>
          <select
            aria-label="Nivel de emisión de prueba"
            data-testid="physical-loopback-gain-select"
            disabled={isMeasuring}
            value={outputGain}
            onChange={(e) => setOutputGain(Number(e.target.value))}
            className="px-1.5 py-1 rounded-[2px] border border-[var(--case-border-muted)] bg-[var(--case-panel)] text-[10.5px]"
          >
            <option value={0.15}>Conservador (-16 dBFS · 0.15)</option>
            <option value={0.2}>Suave (-14 dBFS · 0.20)</option>
            <option value={0.35}>Estándar (-9 dBFS · 0.35)</option>
            <option value={0.55}>Alto (-5 dBFS · 0.55)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span style={{ color: 'var(--case-ink-muted)' }}>ESTABILIZACIÓN PREVIA</span>
          <select
            aria-label="Ventana de estabilización previa"
            data-testid="physical-loopback-stabilization-select"
            disabled={isMeasuring}
            value={stabilizationWindowMs}
            onChange={(e) => setStabilizationWindowMs(Number(e.target.value))}
            className="px-1.5 py-1 rounded-[2px] border border-[var(--case-border-muted)] bg-[var(--case-panel)] text-[10.5px]"
          >
            <option value={250}>250 ms (descarte inicial)</option>
            <option value={500}>500 ms (predeterminado)</option>
            <option value={1000}>1000 ms (extendida)</option>
            <option value={1500}>1500 ms (estricta)</option>
          </select>
        </label>
      </div>

      {diagnostics.audioEngine.outputSinkWarning && (
        <div
          data-testid="physical-loopback-engine-sink-warning"
          style={{ borderColor: 'var(--case-accent-2)', color: 'var(--case-ink)' }}
          className="case-panel-soft p-2 border font-mono text-[10px]"
        >
          <strong>Aviso de salida del motor principal:</strong> {diagnostics.audioEngine.outputSinkWarning}
        </div>
      )}

      {/* Primary Action Bar + Isolation Experiment Modes A/B/C */}
      <div className="flex flex-col gap-2 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div style={{ color: 'var(--case-ink-muted)' }} className="font-mono text-[10px]">
            Entrada: <strong style={{ color: 'var(--case-ink)' }}>{resolvedInputLabel}</strong> · Salida:{' '}
            <strong style={{ color: 'var(--case-ink)' }}>{resolvedOutputLabel}</strong> · Frecuencia:{' '}
            <strong style={{ color: 'var(--case-ink)' }}>{diagnostics.audioEngine.deviceSampleRate} Hz</strong>
            {isMeasuring && (
              <span style={{ color: 'var(--case-accent-2)' }} className="ml-2 font-bold">
                {activeRunLabel ? `${activeRunLabel} · ` : ''}
                {progress?.roundIndex && progress?.totalRounds
                  ? `Ronda ${progress.roundIndex}/${progress.totalRounds} · `
                  : ''}
                {progress?.phase === 'stabilizing'
                  ? `Estabilizando y descartando muestras iniciales (${progress.stabilizationTargetMs ?? stabilizationWindowMs} ms)...`
                  : progress?.phase === 'inter-round-wait'
                    ? 'Pausa entre rondas...'
                    : progress?.phase === 'rebuilding-context'
                      ? 'Reconstruyendo AudioContext principal...'
                      : progress?.phase === 'noise-check'
                        ? 'Verificando piso de ruido previo...'
                        : progress?.phase === 'measuring'
                          ? `Midiendo toma ${Math.min(progress.totalTrials, Math.max(1, progress.currentTrialIndex))} de ${progress.totalTrials} (completadas ${progress.completedTrials}/${progress.totalTrials})...`
                          : 'Inicializando en AudioContext principal...'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isMeasuring ? (
              <button
                type="button"
                data-testid="physical-loopback-cancel-btn"
                onClick={handleCancelMeasurement}
                className="case-drawn-btn px-3 py-1 text-[10.5px] font-mono font-bold cursor-pointer"
              >
                Cancelar medición
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="physical-loopback-start-btn"
                  disabled={!canAttemptConnection || isSafetyBlocked}
                  onClick={() => void handleStartActiveMeasurement()}
                  className="case-drawn-btn-accent px-3 py-1 text-[10.5px] font-mono font-bold cursor-pointer disabled:opacity-50"
                >
                  {report ? 'Repetir medición activa' : 'Iniciar medición física'}
                </button>
                {onPrepareLoopbackProfile && (
                  <>
                    <button
                      type="button"
                      data-testid="physical-loopback-run-balanced-btn"
                      disabled={!canAttemptConnection || isSafetyBlocked}
                      onClick={() => void handleRunProfileTrial('balanced')}
                      className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
                    >
                      Prueba A: BALANCED
                    </button>
                    <button
                      type="button"
                      data-testid="physical-loopback-run-lowlatency-btn"
                      disabled={!canAttemptConnection || isSafetyBlocked}
                      onClick={() => void handleRunProfileTrial('low-latency')}
                      className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
                    >
                      Prueba B: LOW LATENCY
                    </button>
                    <button
                      type="button"
                      data-testid="physical-loopback-compare-ab-btn"
                      disabled={!canAttemptConnection || isSafetyBlocked}
                      onClick={() => void handleRunBalancedVsLowComparison()}
                      className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
                    >
                      Comparar A → B
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Isolation Modes Bar (Intervención 05: Modes A, B, C) */}
        {!isMeasuring && (
          <div
            style={{ borderColor: 'var(--case-border-muted)' }}
            className="case-panel-soft p-2 border flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]"
          >
            <div className="flex flex-col">
              <span className="font-bold uppercase text-[9.5px]">
                Experimentos de Aislamiento de Variabilidad (Modos A, B, C)
              </span>
              <span style={{ color: 'var(--case-ink-muted)' }} className="text-[9.5px]">
                Modo A fija contexto + stream (3 rondas · pausa 1 s) · Modo B reabre solo MediaStream (3 rondas) · Modo C reconstruye AudioContext conservando el stream.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="physical-loopback-mode-a-btn"
                disabled={!canAttemptConnection || isSafetyBlocked}
                onClick={() => void handleRunExperimentMode('mode-a-stable')}
                className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
              >
                Modo A: 3× Fijos
              </button>
              <button
                type="button"
                data-testid="physical-loopback-mode-b-btn"
                disabled={!canAttemptConnection || isSafetyBlocked}
                onClick={() => void handleRunExperimentMode('mode-b-reopen-stream')}
                className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
              >
                Modo B: 3× Reabrir Stream
              </button>
              {onPrepareLoopbackProfile && (
                <button
                  type="button"
                  data-testid="physical-loopback-mode-c-btn"
                  disabled={!canAttemptConnection || isSafetyBlocked}
                  onClick={() => void handleRunExperimentMode('mode-c-rebuild-context')}
                  className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
                >
                  Modo C: Rebuild AudioContext
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Results: Active Run (A: Physical RTL, B: Methodological Scope, C: API Estimates + Stabilization + Streams) */}
      {report && (
        <div
          data-testid="physical-loopback-results"
          style={{ borderColor: 'var(--case-border-muted)' }}
          className="pt-2 border-t flex flex-col gap-2"
        >
          {report.warnings.length > 0 && (
            <div
              data-testid="physical-loopback-warnings"
              style={{ borderColor: 'var(--case-accent-2)', color: 'var(--case-ink)' }}
              className="case-panel-soft p-2 border font-mono text-[10px] flex flex-col gap-0.5"
            >
              <span className="font-bold uppercase text-[9.5px]">Observaciones y advertencias de validez:</span>
              {report.warnings.map((w, idx) => (
                <span key={idx}>• {w}</span>
              ))}
            </div>
          )}

          {report.outputSinkWarning && (
            <div
              data-testid="physical-loopback-sink-warning"
              style={{ borderColor: 'var(--case-accent-2)', color: 'var(--case-ink)' }}
              className="case-panel-soft p-2 border font-mono text-[10px]"
            >
              <strong>Aviso selección de salida:</strong> {report.outputSinkWarning}
            </div>
          )}

          {report.error && (
            <div
              data-testid="physical-loopback-error"
              style={{ borderColor: 'var(--case-danger)', color: 'var(--case-danger)' }}
              className="case-panel-soft p-2 border font-mono text-[10.5px] font-bold"
            >
              {report.error}
            </div>
          )}

          {/* Block A: Measured Physical Loopback Latency */}
          <div className="case-panel-soft p-2.5 border border-[var(--case-border-muted)] flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase">
                A. Medición Física Real — AudioContext Principal ({formatProfileLabel(report.performanceProfile)} · {report.audioContextLogicalId})
              </span>
              <span style={{ color: 'var(--case-ink-muted)' }} className="font-mono text-[9.5px] tabular-nums">
                Origen: AudioContext Principal ·{' '}
                hint sol./reg.: {report.requestedLatencyHint} / {report.appliedLatencyHint ?? 'N/D'} ·{' '}
                Backend: {report.audioBackend} ({report.executionMode} · {report.workletQuantumFrames} smp) ·{' '}
                {report.sampleRate} Hz ·{' '}
                {report.outputSinkApplied ? 'salida aplicada' : 'salida predeterminada SO'}
              </span>
            </div>

            {report.measurement ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 font-mono text-[10.5px] tabular-nums">
                  <div className="case-panel p-2">
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      RTL FÍSICA PROMEDIO (MEDIDA)
                    </div>
                    <div data-testid="physical-loopback-avg-ms" className="font-bold text-xs">
                      {report.measurement.averageRoundTripMs !== null
                        ? `${report.measurement.averageRoundTripMs.toFixed(2)} ms`
                        : 'Inválida'}
                    </div>
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      {report.measurement.averageRoundTripSamples !== null
                        ? `${report.measurement.averageRoundTripSamples.toFixed(1)} smp`
                        : '—'}
                    </div>
                  </div>

                  <div className="case-panel p-2">
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      MÍNIMA / MÁXIMA (MEDIDA)
                    </div>
                    <div data-testid="physical-loopback-minmax-ms" className="font-bold">
                      {report.measurement.minRoundTripMs !== null &&
                      report.measurement.maxRoundTripMs !== null
                        ? `${report.measurement.minRoundTripMs.toFixed(2)} / ${report.measurement.maxRoundTripMs.toFixed(2)} ms`
                        : '—'}
                    </div>
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      Rango real medido
                    </div>
                  </div>

                  <div className="case-panel p-2">
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      VARIABILIDAD INTRA-SESIÓN
                    </div>
                    <div data-testid="physical-loopback-variability-ms" className="font-bold">
                      {report.measurement.variabilitySpreadMs !== null
                        ? `${report.measurement.variabilitySpreadMs.toFixed(2)} ms`
                        : '—'}
                    </div>
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      {report.measurement.variabilityStdDevMs !== null
                        ? `σ = ${report.measurement.variabilityStdDevMs.toFixed(2)} ms`
                        : '—'}
                    </div>
                  </div>

                  <div className="case-panel p-2">
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      TOMAS VÁLIDAS
                    </div>
                    <div data-testid="physical-loopback-valid-count" className="font-bold">
                      {report.measurement.validTrials} / {report.measurement.requestedTrials}
                    </div>
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      Completadas: {report.measurement.completedTrials}
                    </div>
                  </div>

                  <div className="case-panel p-2">
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      CORRELACIÓN PROMEDIO
                    </div>
                    <div data-testid="physical-loopback-avg-corr" className="font-bold">
                      {report.averageCorrelation !== null
                        ? report.averageCorrelation.toFixed(3)
                        : '—'}
                    </div>
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      Offset gen/det: {report.measurement.generatorDetectorOffsetSamples} smp
                    </div>
                  </div>

                  <div className="case-panel p-2">
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      ESTABILIZACIÓN Y RUIDO
                    </div>
                    <div data-testid="physical-loopback-stabilization-summary" className="font-bold">
                      {report.stabilization.confirmed ? 'OK' : 'NO CONF.'} ({report.stabilization.requestedMs} ms)
                    </div>
                    <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                      Descartadas: {report.stabilization.discardedSamples} smp · RMS {report.measurement.noiseFloorRms.toFixed(4)}
                    </div>
                  </div>
                </div>

                {/* Per-trial log */}
                {report.measurement.trials.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5 font-mono text-[9.5px] tabular-nums">
                    {report.measurement.trials.map((t) => (
                      <div
                        key={t.trialIndex}
                        style={{
                          borderColor: t.valid ? 'var(--case-ok)' : 'var(--case-danger)',
                        }}
                        className="case-panel p-1.5 border rounded-[2px]"
                      >
                        <div className="flex items-center justify-between font-bold">
                          <span>Toma #{t.trialIndex}</span>
                          <span style={{ color: t.valid ? 'var(--case-ok)' : 'var(--case-danger)' }}>
                            {t.valid ? `${t.roundTripMs.toFixed(2)} ms` : 'INVÁLIDA'}
                          </span>
                        </div>
                        <div style={{ color: 'var(--case-ink-muted)' }}>
                          r={t.correlation.toFixed(3)} · pico={t.capturePeak.toFixed(3)}
                        </div>
                        {t.invalidDetail && (
                          <div style={{ color: 'var(--case-danger)' }} className="truncate" title={t.invalidDetail}>
                            {t.invalidDetail}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--case-ink-muted)' }} className="font-mono text-[10px]">
                La medición no alcanzó a completar las tomas válidas.
              </div>
            )}
          </div>

          {/* Block B & C: Honest separation between Physical RTL and Browser API Estimates / Stream & Stabilization Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[10px]">
            <div className="case-panel-soft p-2 border border-[var(--case-border-muted)] flex flex-col gap-1 tabular-nums">
              <div className="font-bold uppercase text-[9.5px]">
                B. Alcance Metodológico y Estabilización
              </div>
              <p style={{ color: 'var(--case-ink-muted)' }}>
                El loopback físico mide únicamente la latencia total combinada de ida y vuelta. No separa DAC, ADC ni FIFO interno, y el parámetro <code>appliedLatencyHint</code> solo confirma qué valor aceptó el constructor (no reduce por sí mismo los buffers del sistema operativo).
              </p>
              <div>
                Referencia aritmética RTL / 2 (NO medida unidireccional):{' '}
                <strong data-testid="physical-loopback-symmetric-estimate">
                  {report.measurement?.symmetricOneWayEstimateMs !== null &&
                  report.measurement?.symmetricOneWayEstimateMs !== undefined
                    ? `${report.measurement.symmetricOneWayEstimateMs.toFixed(2)} ms`
                    : 'No disponible'}
                </strong>
              </div>
              <div data-testid="physical-loopback-stabilization-details" style={{ color: 'var(--case-ink-muted)' }}>
                Estabilización: solicitada <strong>{report.stabilization.requestedMs} ms</strong> · efectiva{' '}
                <strong>{report.stabilization.effectiveElapsedMs.toFixed(1)} ms</strong> · descartadas{' '}
                <strong>{report.stabilization.discardedSamples} smp</strong> · estado ctx/track:{' '}
                <strong>{report.stabilization.audioContextState}/{report.stabilization.trackReadyState}</strong>
                {report.stabilization.firstTrialStartIso
                  ? ` · 1ª toma: ${report.stabilization.firstTrialStartIso}`
                  : ''}
              </div>
            </div>

            <div
              data-testid="physical-loopback-api-estimates"
              className="case-panel-soft p-2 border border-[var(--case-border-muted)] flex flex-col gap-1 tabular-nums"
            >
              <div className="font-bold uppercase text-[9.5px]">
                C. Métricas Informadas por APIs y Streams (NO medición física)
              </div>
              <div>
                AudioContext.baseLatency (API):{' '}
                <strong>
                  {report.apiEstimate.baseLatencyMs !== null
                    ? `${report.apiEstimate.baseLatencyMs.toFixed(2)} ms`
                    : 'No disponible'}
                </strong>
              </div>
              <div>
                AudioContext.outputLatency ({report.apiEstimate.outputLatencySource}):{' '}
                <strong>
                  {report.apiEstimate.outputLatencyMs !== null
                    ? `${report.apiEstimate.outputLatencyMs.toFixed(2)} ms`
                    : 'No disponible'}
                </strong>
              </div>
              <div>
                MediaStreamTrack.getSettings().latency (API):{' '}
                <strong>
                  {report.apiEstimate.captureLatencyMs !== null
                    ? `${report.apiEstimate.captureLatencyMs.toFixed(2)} ms`
                    : 'No disponible'}
                </strong>
              </div>
              <div>
                Frecuencia contexto vs track:{' '}
                <strong>{report.sampleRate} Hz</strong> (AudioContext) ·{' '}
                <strong
                  data-testid="physical-loopback-track-sample-rate"
                  style={{
                    color: report.apiEstimate.sampleRateMismatch
                      ? 'var(--case-danger)'
                      : 'var(--case-ink)',
                  }}
                >
                  {report.apiEstimate.reportedInputSampleRate !== null
                    ? `${report.apiEstimate.reportedInputSampleRate} Hz`
                    : 'No disponible'}
                </strong>{' '}
                (MediaStreamTrack)
                {report.apiEstimate.sampleRateMismatch ? ' · DESAJUSTE DE FRECUENCIA' : ''}
              </div>
              <div style={{ color: 'var(--case-ink-muted)' }}>
                Track: ch={report.inputStreamInfo.channelCount ?? 'N/D'} · readyState=
                <strong>{report.inputStreamInfo.trackReadyState}</strong> · quantum={report.workletQuantumFrames} smp · streamId=
                <span title={report.inputStreamInfo.streamId ?? undefined}>
                  {report.inputStreamInfo.streamId ? report.inputStreamInfo.streamId.slice(0, 14) : 'N/D'}
                </span>
              </div>
              <div data-testid="physical-loopback-concurrent-streams" style={{ color: 'var(--case-ink-muted)' }}>
                Streams en pestaña: <strong>{report.concurrentStreams.totalObservableStreamsInTab}</strong>{' '}
                (AudioEngine en dispositivo: {report.concurrentStreams.engineStreamsForSelectedDeviceCount} · diagnóstico:{' '}
                {report.concurrentStreams.diagnosticStreamsOpen})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Round Experiment Results (Modes A, B, C) */}
      {anyExperimentExists && (
        <div
          data-testid="physical-loopback-experiment-results"
          style={{ borderColor: 'var(--case-border-muted)' }}
          className="case-panel-soft p-2.5 border flex flex-col gap-2 font-mono text-[10px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold uppercase text-[9.5px]">
              Resultados de Aislamiento de Variabilidad (Intervención 05)
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {modeAReport && (
                <button
                  type="button"
                  data-testid="experiment-tab-mode-a"
                  onClick={() => setActiveExperimentTab('mode-a-stable')}
                  style={
                    activeExperimentTab === 'mode-a-stable'
                      ? { backgroundColor: 'var(--case-accent-2)', color: 'var(--case-accent-2-ink)' }
                      : undefined
                  }
                  className="case-drawn-btn px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer"
                >
                  Modo A ({modeAReport.status})
                </button>
              )}
              {modeBReport && (
                <button
                  type="button"
                  data-testid="experiment-tab-mode-b"
                  onClick={() => setActiveExperimentTab('mode-b-reopen-stream')}
                  style={
                    activeExperimentTab === 'mode-b-reopen-stream'
                      ? { backgroundColor: 'var(--case-accent-2)', color: 'var(--case-accent-2-ink)' }
                      : undefined
                  }
                  className="case-drawn-btn px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer"
                >
                  Modo B ({modeBReport.status})
                </button>
              )}
              {modeCReport && (
                <button
                  type="button"
                  data-testid="experiment-tab-mode-c"
                  onClick={() => setActiveExperimentTab('mode-c-rebuild-context')}
                  style={
                    activeExperimentTab === 'mode-c-rebuild-context'
                      ? { backgroundColor: 'var(--case-accent-2)', color: 'var(--case-accent-2-ink)' }
                      : undefined
                  }
                  className="case-drawn-btn px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer"
                >
                  Modo C ({modeCReport.status})
                </button>
              )}
            </div>
          </div>

          {displayedExperiment && (
            <div className="flex flex-col gap-2 tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{displayedExperiment.title}</span>
                <span
                  data-testid="experiment-status-label"
                  style={{
                    color:
                      displayedExperiment.status === 'COMPLETADO'
                        ? 'var(--case-ok)'
                        : displayedExperiment.status === 'COMPLETADO CON LIMITACIÓN'
                          ? 'var(--case-accent-2)'
                          : 'var(--case-danger)',
                  }}
                  className="font-bold"
                >
                  {displayedExperiment.status} ({displayedExperiment.validRounds}/{displayedExperiment.totalRounds} rondas válidas)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="case-panel p-1.5">
                  <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                    PROMEDIO ENTRE RONDAS
                  </div>
                  <div data-testid="experiment-overall-avg-ms" className="font-bold">
                    {displayedExperiment.overallAverageMs !== null
                      ? `${displayedExperiment.overallAverageMs.toFixed(2)} ms`
                      : 'No disponible'}
                  </div>
                </div>
                <div className="case-panel p-1.5">
                  <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                    VARIACIÓN ENTRE RONDAS
                  </div>
                  <div data-testid="experiment-interround-spread-ms" className="font-bold">
                    {displayedExperiment.interRoundSpreadMs !== null
                      ? `${displayedExperiment.interRoundSpreadMs.toFixed(2)} ms (σ=${displayedExperiment.interRoundStdDevMs?.toFixed(2) ?? '0.00'})`
                      : 'No disponible'}
                  </div>
                </div>
                <div className="case-panel p-1.5">
                  <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                    INSTANCIAS INVARIANTES
                  </div>
                  <div className="font-bold">
                    Ctx: {displayedExperiment.sameAudioContextAcrossRounds ? 'Mismo' : 'Reconstruido'} · Stream:{' '}
                    {displayedExperiment.sameStreamAcrossRounds ? 'Mismo' : 'Reabierto'}
                  </div>
                </div>
                <div className="case-panel p-1.5">
                  <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
                    STREAMS CONCURRENTES
                  </div>
                  <div className="font-bold">
                    Obs: {displayedExperiment.concurrentStreams.totalObservableStreamsInTab} (Motor:{' '}
                    {displayedExperiment.concurrentStreams.engineStreamsForSelectedDeviceCount})
                  </div>
                </div>
              </div>

              {displayedExperiment.rounds.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[9.5px]">
                    <thead>
                      <tr
                        style={{ borderColor: 'var(--case-border-muted)', color: 'var(--case-ink-muted)' }}
                        className="border-b"
                      >
                        <th className="py-1 pr-2">Ronda</th>
                        <th className="py-1 pr-2">AudioContext ID</th>
                        <th className="py-1 pr-2">Stream ID</th>
                        <th className="py-1 pr-2">Perfil / Hint</th>
                        <th className="py-1 pr-2">Hz Ctx / Track</th>
                        <th className="py-1 pr-2">Estabilización</th>
                        <th className="py-1 pr-2">RTL Prom.</th>
                        <th className="py-1">Tomas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--case-border-muted)]">
                      {displayedExperiment.rounds.map((r) => (
                        <tr key={r.roundIndex}>
                          <td className="py-1 pr-2 font-bold">#{r.roundIndex}</td>
                          <td className="py-1 pr-2">{r.audioContextLogicalId}</td>
                          <td className="py-1 pr-2">{r.streamId ?? 'N/D'}</td>
                          <td className="py-1 pr-2">
                            {r.report.performanceProfile} ({r.report.appliedLatencyHint ?? 'N/D'})
                          </td>
                          <td className="py-1 pr-2">
                            {r.sampleRate} / {r.report.apiEstimate.reportedInputSampleRate ?? 'N/D'}
                          </td>
                          <td className="py-1 pr-2">
                            {r.report.stabilization.requestedMs} ms ({r.report.stabilization.discardedSamples} smp)
                          </td>
                          <td className="py-1 pr-2 font-bold">
                            {r.report.measurement?.averageRoundTripMs !== null &&
                            r.report.measurement?.averageRoundTripMs !== undefined
                              ? `${r.report.measurement.averageRoundTripMs.toFixed(2)} ms`
                              : 'Inválida'}
                          </td>
                          <td className="py-1">
                            {r.report.measurement
                              ? `${r.report.measurement.validTrials}/${r.report.measurement.requestedTrials}`
                              : '0/5'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {displayedExperiment.limitationDetected && displayedExperiment.limitationReason && (
                <div
                  data-testid="experiment-limitation-box"
                  style={{ borderColor: 'var(--case-accent-2)' }}
                  className="case-panel p-2 border flex flex-col gap-1"
                >
                  <div className="font-bold">
                    Limitación técnica registrada: {displayedExperiment.limitationReason}
                  </div>
                  {displayedExperiment.alternativeMethodProposal && (
                    <div style={{ color: 'var(--case-ink-muted)' }}>
                      {displayedExperiment.alternativeMethodProposal}
                    </div>
                  )}
                </div>
              )}

              {displayedExperiment.error && (
                <div style={{ color: 'var(--case-danger)' }} className="font-bold">
                  {displayedExperiment.error}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Comparative Block D: BALANCED vs LOW LATENCY on Principal AudioContext + Complete JSON Export */}
      <div
        data-testid="physical-loopback-comparison-table"
        style={{ borderColor: 'var(--case-border-muted)' }}
        className="case-panel-soft p-2.5 border flex flex-col gap-2 font-mono text-[10px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold uppercase text-[9.5px]">
            D. Comparación Física BALANCED vs LOW LATENCY (AudioContext Principal)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              style={{
                color:
                  comparisonEvaluation.state === 'valid'
                    ? 'var(--case-ok)'
                    : comparisonEvaluation.state === 'invalid'
                      ? 'var(--case-danger)'
                      : 'var(--case-ink-muted)',
              }}
              data-testid="physical-loopback-comparison-status"
              className="font-bold text-[9.5px]"
            >
              {comparisonEvaluation.state === 'valid'
                ? 'COMPARACIÓN VÁLIDA'
                : comparisonEvaluation.state === 'invalid'
                  ? 'COMPARACIÓN INVÁLIDA'
                  : comparisonEvaluation.state === 'partial'
                    ? 'PARCIAL'
                    : 'SIN MEDIR'}
            </span>
            <button
              type="button"
              data-testid="physical-loopback-export-json-btn"
              disabled={!hasAnyDataToExport}
              onClick={handleDownloadExportJson}
              className="case-drawn-btn px-2 py-0.5 text-[9.5px] font-mono font-bold cursor-pointer disabled:opacity-50"
            >
              Exportar JSON
            </button>
            <button
              type="button"
              data-testid="physical-loopback-copy-json-btn"
              disabled={!hasAnyDataToExport}
              onClick={() => void handleCopyExportJson()}
              className="case-drawn-btn px-2 py-0.5 text-[9.5px] font-mono font-bold cursor-pointer disabled:opacity-50"
            >
              Copiar JSON
            </button>
          </div>
        </div>

        {exportStatusNote && (
          <div
            data-testid="physical-loopback-export-note"
            style={{ color: 'var(--case-ok)' }}
            className="text-[9.5px] font-bold"
          >
            {exportStatusNote}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[10px] tabular-nums">
            <thead>
              <tr
                style={{ borderColor: 'var(--case-border-muted)', color: 'var(--case-ink-muted)' }}
                className="border-b"
              >
                <th className="py-1 pr-3">Parámetro</th>
                <th className="py-1 pr-3">BALANCED</th>
                <th className="py-1">LOW LATENCY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--case-border-muted)]">
              <tr>
                <td className="py-1 pr-3 font-semibold">AudioContext</td>
                <td data-testid="compare-balanced-context" className="py-1 pr-3">
                  {balancedReport
                    ? `Principal (${balancedReport.audioContextLogicalId})`
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-context" className="py-1">
                  {lowLatencyReport
                    ? `Principal (${lowLatencyReport.audioContextLogicalId})`
                    : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">latencyHint aplicado (reg.)</td>
                <td data-testid="compare-balanced-hint" className="py-1 pr-3">
                  {balancedReport ? (balancedReport.appliedLatencyHint ?? 'Sin dato') : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-hint" className="py-1">
                  {lowLatencyReport ? (lowLatencyReport.appliedLatencyHint ?? 'Sin dato') : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">Frecuencia AudioContext</td>
                <td data-testid="compare-balanced-rate" className="py-1 pr-3">
                  {balancedReport && balancedReport.sampleRate > 0
                    ? `${balancedReport.sampleRate} Hz`
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-rate" className="py-1">
                  {lowLatencyReport && lowLatencyReport.sampleRate > 0
                    ? `${lowLatencyReport.sampleRate} Hz`
                    : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">Frecuencia captura (track API)</td>
                <td data-testid="compare-balanced-capture-rate" className="py-1 pr-3">
                  {balancedReport
                    ? balancedReport.apiEstimate.reportedInputSampleRate !== null
                      ? `${balancedReport.apiEstimate.reportedInputSampleRate} Hz${balancedReport.apiEstimate.sampleRateMismatch ? ' (DESAJUSTE)' : ''}`
                      : 'No disponible'
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-capture-rate" className="py-1">
                  {lowLatencyReport
                    ? lowLatencyReport.apiEstimate.reportedInputSampleRate !== null
                      ? `${lowLatencyReport.apiEstimate.reportedInputSampleRate} Hz${lowLatencyReport.apiEstimate.sampleRateMismatch ? ' (DESAJUSTE)' : ''}`
                      : 'No disponible'
                    : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">baseLatency (API)</td>
                <td data-testid="compare-balanced-baselatency" className="py-1 pr-3">
                  {formatMsOrStatus(balancedReport?.apiEstimate.baseLatencyMs, Boolean(balancedReport))}
                </td>
                <td data-testid="compare-lowlatency-baselatency" className="py-1">
                  {formatMsOrStatus(
                    lowLatencyReport?.apiEstimate.baseLatencyMs,
                    Boolean(lowLatencyReport)
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">outputLatency (API)</td>
                <td data-testid="compare-balanced-outputlatency" className="py-1 pr-3">
                  {balancedReport
                    ? balancedReport.apiEstimate.outputLatencyMs !== null
                      ? `${balancedReport.apiEstimate.outputLatencyMs.toFixed(2)} ms (${balancedReport.apiEstimate.outputLatencySource})`
                      : 'No disponible'
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-outputlatency" className="py-1">
                  {lowLatencyReport
                    ? lowLatencyReport.apiEstimate.outputLatencyMs !== null
                      ? `${lowLatencyReport.apiEstimate.outputLatencyMs.toFixed(2)} ms (${lowLatencyReport.apiEstimate.outputLatencySource})`
                      : 'No disponible'
                    : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">captureLatency (track API)</td>
                <td data-testid="compare-balanced-capturelatency" className="py-1 pr-3">
                  {formatMsOrStatus(
                    balancedReport?.apiEstimate.captureLatencyMs,
                    Boolean(balancedReport)
                  )}
                </td>
                <td data-testid="compare-lowlatency-capturelatency" className="py-1">
                  {formatMsOrStatus(
                    lowLatencyReport?.apiEstimate.captureLatencyMs,
                    Boolean(lowLatencyReport)
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">RTL física (medida)</td>
                <td data-testid="compare-balanced-rtl" className="py-1 pr-3 font-bold">
                  {balancedReport?.measurement?.valid &&
                  balancedReport.measurement.averageRoundTripMs !== null
                    ? `${balancedReport.measurement.averageRoundTripMs.toFixed(2)} ms`
                    : balancedReport
                      ? 'Inválida'
                      : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-rtl" className="py-1 font-bold">
                  {lowLatencyReport?.measurement?.valid &&
                  lowLatencyReport.measurement.averageRoundTripMs !== null
                    ? `${lowLatencyReport.measurement.averageRoundTripMs.toFixed(2)} ms`
                    : lowLatencyReport
                      ? 'Inválida'
                      : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">Variabilidad intra-sesión</td>
                <td data-testid="compare-balanced-variability" className="py-1 pr-3">
                  {balancedReport?.measurement?.valid &&
                  balancedReport.measurement.variabilitySpreadMs !== null
                    ? `${balancedReport.measurement.variabilitySpreadMs.toFixed(2)} ms`
                    : balancedReport
                      ? 'Inválida'
                      : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-variability" className="py-1">
                  {lowLatencyReport?.measurement?.valid &&
                  lowLatencyReport.measurement.variabilitySpreadMs !== null
                    ? `${lowLatencyReport.measurement.variabilitySpreadMs.toFixed(2)} ms`
                    : lowLatencyReport
                      ? 'Inválida'
                      : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">Estabilización</td>
                <td data-testid="compare-balanced-stabilization" className="py-1 pr-3">
                  {balancedReport
                    ? `${balancedReport.stabilization.requestedMs} ms (${balancedReport.stabilization.discardedSamples} smp · ${balancedReport.stabilization.confirmed ? 'OK' : 'NO CONF.'})`
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-stabilization" className="py-1">
                  {lowLatencyReport
                    ? `${lowLatencyReport.stabilization.requestedMs} ms (${lowLatencyReport.stabilization.discardedSamples} smp · ${lowLatencyReport.stabilization.confirmed ? 'OK' : 'NO CONF.'})`
                    : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">Streams activos (pestaña)</td>
                <td data-testid="compare-balanced-streams" className="py-1 pr-3">
                  {balancedReport
                    ? `${balancedReport.concurrentStreams.totalObservableStreamsInTab} (Motor: ${balancedReport.concurrentStreams.engineStreamsForSelectedDeviceCount})`
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-streams" className="py-1">
                  {lowLatencyReport
                    ? `${lowLatencyReport.concurrentStreams.totalObservableStreamsInTab} (Motor: ${lowLatencyReport.concurrentStreams.engineStreamsForSelectedDeviceCount})`
                    : 'Sin medir'}
                </td>
              </tr>
              <tr>
                <td className="py-1 pr-3 font-semibold">Advertencias</td>
                <td data-testid="compare-balanced-warnings" className="py-1 pr-3">
                  {balancedReport
                    ? balancedReport.warnings.length > 0
                      ? balancedReport.warnings.join(' | ')
                      : 'Ninguna'
                    : 'Sin medir'}
                </td>
                <td data-testid="compare-lowlatency-warnings" className="py-1">
                  {lowLatencyReport
                    ? lowLatencyReport.warnings.length > 0
                      ? lowLatencyReport.warnings.join(' | ')
                      : 'Ninguna'
                    : 'Sin medir'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {identicalBaseLatencyObserved && (
          <div
            data-testid="compare-identical-baselatency-note"
            style={{ borderColor: 'var(--case-accent-2)', color: 'var(--case-ink)' }}
            className="case-panel p-1.5 border text-[9.5px]"
          >
            <strong>Observación API:</strong> <code>AudioContext.baseLatency</code> resultó idéntica en BALANCED y LOW LATENCY (
            {balancedReport?.apiEstimate.baseLatencyMs?.toFixed(2)} ms). Esto no concluye automáticamente que toda la ruta tenga idéntica latencia ni demuestra reducción o ausencia de buffering en todas las etapas.
          </div>
        )}

        <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9.5px]">
          {comparisonEvaluation.message}
        </div>
      </div>
    </section>
  );
};
