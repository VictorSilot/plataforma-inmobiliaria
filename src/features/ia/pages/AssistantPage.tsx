import { useState } from 'react';
import { useCurrentCompany } from '@/hooks/useCurrentCompany';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Alert, Badge, Button, Card, CardBody, Field, Input } from '@/components/ui';
import { useAskLocalAssistant, useCompanyDataSnapshot, useLlmStatus } from '../hooks';
import {
  LOCAL_ASSISTANT_CAPABILITIES,
  LOCAL_ASSISTANT_LABEL,
  type AssistantAnswer,
} from '../types';

interface ChatEntry {
  role: 'user' | 'assistant';
  question?: string;
  answer?: AssistantAnswer;
}

const SUGGESTED_QUESTIONS: string[] = [
  'Dame un resumen de la cartera',
  '¿Qué alquileres vencen esta semana?',
  '¿Qué contratos vencen pronto?',
  '¿Qué visitas hay esta semana?',
  '¿Cuántos clientes tenemos?',
];

export function AssistantPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const { data: snapshot, isLoading, isError, error } = useCompanyDataSnapshot(companyId);
  const { data: llmStatus } = useLlmStatus();
  const ask = useAskLocalAssistant();
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<ChatEntry[]>([]);

  if (companyLoading) return <p className="text-sm text-slate-500">Cargando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">No tienes empresa todavía. Crea una empresa para usar el asistente.</Alert>;
  }

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !snapshot || ask.isPending) return;
    setQuestion('');
    setHistory((prev) => [...prev, { role: 'user', question: trimmed }]);
    ask.mutate(
      { question: trimmed, snapshot, companyId, actorId: profile?.id ?? null },
      {
        onSuccess: (answer) => setHistory((prev) => [...prev, { role: 'assistant', answer }]),
        onError: (err) =>
          setHistory((prev) => [
            ...prev,
            {
              role: 'assistant',
              answer: {
                mode: 'local',
                intent: 'unknown',
                text: `No pude responder: ${err.message}`,
                suggestion: null,
                sources: [],
                answeredAt: new Date().toISOString(),
              },
            },
          ]),
      },
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Asistente de IA</h1>
        <p className="mt-1 text-sm text-slate-500">
          Responde solo con los datos reales de tu empresa. No inventa valores, clientes ni fechas, y no decide
          asuntos financieros, contractuales o judiciales: solo resume y sugiere acciones para que una persona las
          apruebe.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="info">{LOCAL_ASSISTANT_LABEL}</Badge>
        {llmStatus && !llmStatus.configured ? (
          <Badge variant="warning">Modelo de lenguaje: no configurado</Badge>
        ) : (
          <Badge variant="success">Modelo de lenguaje: configurado ({llmStatus?.name})</Badge>
        )}
      </div>

      <Alert variant="warning" title="Modelo de lenguaje no configurado">
        Todavía no se eligió el proveedor de IA ni se configuraron sus credenciales (decisión pendiente de Victor).
        El asistente que funciona hoy es el <strong>asistente local</strong>: un motor determinista que consulta
        únicamente los datos registrados de tu empresa. Ninguna respuesta de esta pantalla proviene de un modelo de
        lenguaje.
      </Alert>

      <Card>
        <CardBody className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Preguntas que el asistente local sabe responder</h2>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-600">
              {LOCAL_ASSISTANT_CAPABILITIES.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-slate-600">
              Cualquier otra pregunta recibe la respuesta: «No tengo ese dato en el sistema».
            </p>
          </div>

          {isLoading && <p className="text-sm text-slate-500">Cargando los datos de tu empresa…</p>}
          {isError && (
            <Alert variant="error">No se pudieron cargar los datos de la empresa: {error.message}</Alert>
          )}
          {snapshot && (
            <p className="text-xs text-slate-500">
              Datos cargados el {new Date(snapshot.generatedAt).toLocaleString('es-ES')} — {snapshot.contactsTotal}{' '}
              clientes, {snapshot.activeRentalsCount} alquileres activos, {snapshot.availablePropertiesCount}{' '}
              inmuebles disponibles.
            </p>
          )}

          <div className="space-y-4">
            {history.length === 0 && (
              <p className="text-sm text-slate-500">
                Haz tu primera pregunta con los ejemplos de abajo o escribe la tuya.
              </p>
            )}
            {history.map((entry, index) =>
              entry.role === 'user' ? (
                <div key={index} className="flex justify-end">
                  <div className="max-w-[80%] rounded-lg bg-emerald-700 px-4 py-2 text-sm text-white">
                    {entry.question}
                  </div>
                </div>
              ) : (
                <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="whitespace-pre-line text-sm text-slate-900">{entry.answer?.text}</p>
                  {entry.answer?.suggestion && (
                    <p className="mt-2 text-sm text-amber-800">
                      <strong>Sugerencia (requiere tu aprobación):</strong> {entry.answer.suggestion}
                    </p>
                  )}
                  {entry.answer && entry.answer.sources.length > 0 && (
                    <p className="mt-2 text-xs text-slate-500">
                      Fuentes: {entry.answer.sources.join(' · ')} — {LOCAL_ASSISTANT_LABEL}
                    </p>
                  )}
                </div>
              ),
            )}
            {ask.isPending && <p className="text-sm text-slate-500">Consultando los datos…</p>}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              send(question);
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="min-w-64 flex-1">
              <Field label="Pregunta">
                <Input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="Ej.: ¿Qué alquileres vencen esta semana?"
                />
              </Field>
            </div>
            <Button type="submit" disabled={!snapshot || ask.isPending || question.trim().length === 0}>
              Preguntar
            </Button>
          </form>

          <div className="flex flex-wrap gap-2">
            {SUGGESTED_QUESTIONS.map((suggested) => (
              <Button
                key={suggested}
                type="button"
                variant="secondary"
                disabled={!snapshot || ask.isPending}
                onClick={() => send(suggested)}
              >
                {suggested}
              </Button>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
