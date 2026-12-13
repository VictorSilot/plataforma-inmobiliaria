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
  'Me dê um resumo da carteira',
  'Quais aluguéis vencem esta semana?',
  'Quais contratos vencem em breve?',
  'Quais visitas há esta semana?',
  'Quantos clientes temos?',
];

export function AssistantPage() {
  const { company, companyId, isLoading: companyLoading } = useCurrentCompany();
  const { profile } = useCurrentUser();
  const { data: snapshot, isLoading, isError, error } = useCompanyDataSnapshot(companyId);
  const { data: llmStatus } = useLlmStatus();
  const ask = useAskLocalAssistant();
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<ChatEntry[]>([]);

  if (companyLoading) return <p className="text-sm text-slate-500">Carregando…</p>;
  if (!company || !companyId) {
    return <Alert variant="warning">Você ainda não tem empresa. Crie uma empresa para usar o assistente.</Alert>;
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
                text: `Não consegui responder: ${err.message}`,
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
        <h1 className="text-2xl font-bold text-slate-900">Assistente de IA</h1>
        <p className="mt-1 text-sm text-slate-500">
          Responde somente com os dados reais da sua empresa. Não inventa valores, clientes nem datas, e não decide
          assuntos financeiros, contratuais ou judiciais: apenas resume e sugere ações para uma pessoa
          aprovar.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="info">{LOCAL_ASSISTANT_LABEL}</Badge>
        {llmStatus && !llmStatus.configured ? (
          <Badge variant="warning">Modelo de linguagem: não configurado</Badge>
        ) : (
          <Badge variant="success">Modelo de linguagem: configurado ({llmStatus?.name})</Badge>
        )}
      </div>

      <Alert variant="warning" title="Modelo de linguagem não configurado">
        Ainda não foi escolhido o provedor de IA nem configuradas suas credenciais (decisão pendente de Victor).
        O assistente que funciona hoje é o <strong>assistente local</strong>: um motor determinístico que consulta
        unicamente os dados registrados da sua empresa. Nenhuma resposta desta tela vem de um modelo de
        linguagem.
      </Alert>

      <Card>
        <CardBody className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Perguntas que o assistente local sabe responder</h2>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-600">
              {LOCAL_ASSISTANT_CAPABILITIES.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-slate-600">
              Qualquer outra pergunta recebe a resposta: «Não tenho esse dado no sistema».
            </p>
          </div>

          {isLoading && <p className="text-sm text-slate-500">Carregando os dados da sua empresa…</p>}
          {isError && (
            <Alert variant="error">Não foi possível carregar os dados da empresa: {error.message}</Alert>
          )}
          {snapshot && (
            <p className="text-xs text-slate-500">
              Dados carregados em {new Date(snapshot.generatedAt).toLocaleString('pt-BR')} — {snapshot.contactsTotal}{' '}
              clientes, {snapshot.activeRentalsCount} aluguéis ativos, {snapshot.availablePropertiesCount}{' '}
              imóveis disponíveis.
            </p>
          )}

          <div className="space-y-4">
            {history.length === 0 && (
              <p className="text-sm text-slate-500">
                Faça sua primeira pergunta com os exemplos abaixo ou escreva a sua.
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
                      <strong>Sugestão (requer sua aprovação):</strong> {entry.answer.suggestion}
                    </p>
                  )}
                  {entry.answer && entry.answer.sources.length > 0 && (
                    <p className="mt-2 text-xs text-slate-500">
                      Fontes: {entry.answer.sources.join(' · ')} — {LOCAL_ASSISTANT_LABEL}
                    </p>
                  )}
                </div>
              ),
            )}
            {ask.isPending && <p className="text-sm text-slate-500">Consultando os dados…</p>}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              send(question);
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="min-w-64 flex-1">
              <Field label="Pergunta">
                <Input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="Ex.: Quais aluguéis vencem esta semana?"
                />
              </Field>
            </div>
            <Button type="submit" disabled={!snapshot || ask.isPending || question.trim().length === 0}>
              Perguntar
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
