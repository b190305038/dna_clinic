import type { PrescriptionClinicalDetails } from '@workspace/api-client-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { useState } from 'react';

const investigationSuggestions = ['CBC', 'ESR', 'CRP', 'RBS', 'HbA1c', 'S. Creatinine', 'Lipid profile', 'Urine R/E', 'Chest X-ray', 'ECG', 'TSH'];
type Exam = NonNullable<PrescriptionClinicalDetails['examination']>;
type Advice = NonNullable<PrescriptionClinicalDetails['advice']>;

export function ClinicalDetailsEditor({ value, onChange, section }: {
  value: PrescriptionClinicalDetails;
  onChange: (value: PrescriptionClinicalDetails) => void;
  section?: 'findings' | 'advice';
}) {
  const [newInvestigation, setNewInvestigation] = useState('');
  const investigations = value.investigations ?? [];
  const updateExam = (key: keyof Exam, text: string) =>
    onChange({ ...value, examination: { ...value.examination, [key]: text } });
  const updateAdvice = (key: keyof Advice, text: string) =>
    onChange({ ...value, advice: { ...value.advice, [key]: text } });
  const addInvestigation = (text: string) => {
    const name = text.trim();
    if (name && !investigations.some(item => item.toLowerCase() === name.toLowerCase()) && investigations.length < 30) {
      onChange({ ...value, investigations: [...investigations, name] });
    }
    setNewInvestigation('');
  };
  return <>
    {section !== 'advice' && (
    <Card>
      <CardHeader className="border-b pb-4"><CardTitle className="text-lg">Clinical findings</CardTitle></CardHeader>
      <CardContent className="pt-6 space-y-5">
        <div className="space-y-2"><Label htmlFor="rx-complaints">C/C · Chief complaints</Label>
          <Textarea id="rx-complaints" rows={3} value={value.chiefComplaints ?? ''}
            onChange={event => onChange({ ...value, chiefComplaints: event.target.value })}
            placeholder="One complaint per line" /></div>
        <div className="space-y-3"><h3 className="font-semibold text-sm">O/E · On examination</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {([
              ['bp', 'BP (mmHg)'], ['pulse', 'Pulse (b/min)'],
              ['temperature', 'Temperature (°F)'], ['spo2', 'SpO₂ (%)'],
            ] as [keyof Exam, string][]).map(([key, label]) =>
              <div className="space-y-2" key={key}><Label htmlFor={`rx-${key}`}>{label}</Label>
                <Input id={`rx-${key}`} value={value.examination?.[key] ?? ''}
                  onChange={event => updateExam(key, event.target.value)} /></div>)}
          </div>
          <Label htmlFor="rx-findings">Findings and observations</Label>
          <Textarea id="rx-findings" rows={3} value={value.examination?.findings ?? ''}
            onChange={event => updateExam('findings', event.target.value)} />
        </div>
        <div className="space-y-3"><Label>Investigations</Label>
          <p className="text-xs text-muted-foreground">Select common tests or add a test name. These notes do not create test orders.</p>
          <div className="flex flex-wrap gap-2">
            {investigationSuggestions.map(name => <Button key={name} type="button" size="sm"
              variant={investigations.includes(name) ? 'default' : 'outline'}
              aria-pressed={investigations.includes(name)}
              onClick={() => onChange({ ...value, investigations: investigations.includes(name)
                ? investigations.filter(item => item !== name)
                : [...investigations, name] })}>{name}</Button>)}
          </div>
          {investigations.filter(name => !investigationSuggestions.includes(name)).map(name =>
            <Button key={name} variant="secondary" size="sm" type="button" title={`Remove ${name}`}
              onClick={() => onChange({ ...value, investigations: investigations.filter(item => item !== name) })}>
              {name} ×</Button>)}
          <div className="flex gap-2"><Input aria-label="Other investigation" placeholder="Other test name"
            maxLength={160} value={newInvestigation} onChange={event => setNewInvestigation(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addInvestigation(newInvestigation); } }} />
            <Button type="button" variant="outline" onClick={() => addInvestigation(newInvestigation)}>Add test</Button></div>
        </div>
      </CardContent>
    </Card>
    )}
    {section !== 'findings' && (
    <Card>
      <CardHeader className="border-b pb-4"><CardTitle className="text-lg">Doctor’s advice</CardTitle></CardHeader>
      <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        {([
          ['diet', 'Dietary advice'], ['lifestyle', 'Lifestyle advice'],
          ['general', 'General instructions'], ['followup', 'Follow-up instructions'],
          ['other', 'Other recommendations'],
        ] as [keyof Advice, string][]).map(([key, label]) =>
          <div className="space-y-2" key={key}><Label htmlFor={`rx-advice-${key}`}>{label}</Label>
            <Textarea id={`rx-advice-${key}`} rows={2} value={value.advice?.[key] ?? ''}
              onChange={event => updateAdvice(key, event.target.value)} /></div>)}
      </CardContent>
    </Card>
    )}
  </>;
}