import { useState } from 'react';
import {
  Info,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import {
  EmptyState,
  NoticeBar,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SectionSurface,
} from '../ui/Primitives';
import {
  findBestForecastWindow,
  getAqiCategory,
  getAqiValueForStandard,
  getStandardMeta,
} from '../../lib/aqi';
import { t } from '../../lib/i18n';
import type {
  AirQualityDataset,
  FamilyMember,
  UserSettings,
} from '../../types/air';

interface GuardianSectionProps {
  dataset: AirQualityDataset | null;
  members: FamilyMember[];
  onAddMember: (member: Omit<FamilyMember, 'id'>) => void;
  onUpdateMember: (member: FamilyMember) => void;
  onRemoveMember: (id: string) => void;
  settings: UserSettings;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const AGE_LABELS: Record<FamilyMember['ageGroup'], string> = {
  child: 'Child (0–12)',
  teen: 'Teen (13–17)',
  adult: 'Adult (18–59)',
  older_adult: 'Older Adult (60+)',
};

const ACTIVITY_LABELS: Record<FamilyMember['activityPreference'], string> = {
  high_outdoor: 'Active outdoors / sports',
  moderate_commute: 'Daily commute & walks',
  mostly_indoors: 'Mostly indoors',
};

const SENSITIVITY_LABELS: Record<FamilyMember['sensitivity'], string> = {
  standard: 'Standard preference',
  sensitive: 'Sensitive to dust or smoke',
  extra_cautious: 'Extra cautious',
};

function getMemberGuidance(member: FamilyMember, aqiLevel: number, bestWindowLabel: string | null) {
  let effective = aqiLevel;
  if (member.ageGroup === 'child' || member.ageGroup === 'older_adult') {
    effective = Math.min(6, effective + 1);
  }
  if (member.sensitivity === 'sensitive' || member.sensitivity === 'extra_cautious') {
    effective = Math.min(6, effective + 1);
  }

  if (effective <= 2) {
    return {
      status: 'Low Precaution',
      color: '#20B879',
      precaution:
        member.ageGroup === 'child'
          ? 'Suitable day for park play and outdoor school breaks.'
          : 'Routine outdoor walks, commutes, and ventilation are well-supported today.',
      reminder: bestWindowLabel
        ? `Cleanest forecast window is around ${bestWindowLabel}.`
        : 'Keep checking hourly changes near rush hours.',
    };
  }
  if (effective === 3) {
    return {
      status: 'Moderate Care',
      color: '#EAB308',
      precaution:
        member.ageGroup === 'older_adult'
          ? 'Keep outdoor walks gentle and prefer tree-lined parks away from traffic.'
          : member.ageGroup === 'child'
            ? 'Prefer shorter outdoor play sessions away from dusty roads.'
            : 'Moderate heavy outdoor exertion during traffic peak hours.',
      reminder: bestWindowLabel
        ? `Aim for outdoor plans near ${bestWindowLabel}.`
        : 'Take hydration breaks and avoid busy intersections.',
    };
  }
  if (effective === 4) {
    return {
      status: 'Limit Exposure',
      color: '#F97316',
      precaution:
        member.ageGroup === 'child'
          ? 'Shift active play indoors today and use a properly sized N95/KF94 mask for outdoor commutes if comfortable.'
          : member.ageGroup === 'older_adult'
            ? 'Avoid prolonged outdoor stays; keep living spaces ventilated only during cleaner hours or filtered.'
            : 'Move intense workouts indoors and carry a well-fitted N95 mask on commutes.',
      reminder: 'Re-check air quality before evening outings.',
    };
  }
  return {
    status: 'Stay Indoors',
    color: '#EF4444',
    precaution:
      'Minimise outdoor time, keep exterior windows shut, and wear a well-sealed N95 respirator for unavoidable trips.',
    reminder: 'Avoid indoor smoke sources such as incense, frying fumes without exhaust, or candles.',
  };
}

export function GuardianSection({
  dataset,
  members,
  onAddMember,
  onUpdateMember,
  onRemoveMember,
  settings,
  onNotify,
}: GuardianSectionProps) {
  const [name, setName] = useState('');
  const [ageGroup, setAgeGroup] = useState<FamilyMember['ageGroup']>('adult');
  const [activityPreference, setActivityPreference] =
    useState<FamilyMember['activityPreference']>('moderate_commute');
  const [sensitivity, setSensitivity] = useState<FamilyMember['sensitivity']>('standard');
  const [notes, setNotes] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);

  const lang = settings.language;
  const standard = settings.aqiStandard;
  const standardMeta = getStandardMeta(standard);
  const currentAqi = dataset ? getAqiValueForStandard(dataset.current, standard) : null;
  const category = getAqiCategory(currentAqi, standard);
  const bestWindow = dataset ? findBestForecastWindow(dataset.hourly, standard, 6, 20, 2) : null;

  const resetForm = () => {
    setName('');
    setAgeGroup('adult');
    setActivityPreference('moderate_commute');
    setSensitivity('standard');
    setNotes('');
    setEditingMemberId(null);
    setShowAddForm(false);
  };

  const handleStartEdit = (member: FamilyMember) => {
    setName(member.name);
    setAgeGroup(member.ageGroup);
    setActivityPreference(member.activityPreference);
    setSensitivity(member.sensitivity);
    setNotes(member.notes);
    setEditingMemberId(member.id);
    setShowAddForm(true);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      onNotify('Please enter a name or nickname.', 'error');
      return;
    }
    if (editingMemberId) {
      onUpdateMember({
        id: editingMemberId,
        name: trimmed,
        ageGroup,
        activityPreference,
        sensitivity,
        notes: notes.trim(),
      });
      onNotify(`Updated ${trimmed}'s local profile.`, 'success');
    } else {
      onAddMember({
        name: trimmed,
        ageGroup,
        activityPreference,
        sensitivity,
        notes: notes.trim(),
      });
      onNotify(`Added ${trimmed} to local family profiles.`, 'success');
    }
    resetForm();
  };

  const fieldClass =
    'w-full h-10 px-3 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-subtle)] text-sm';

  return (
    <div className="space-y-9">
      <PageHeader
        kicker={<span>{dataset?.location.name || 'Your City'} · {standardMeta.shortName} · On-Device Profiles</span>}
        title={t(lang, 'Family Air Guardian', 'परिवार वायु सुरक्षा')}
        subtitle={t(
          lang,
          'Age- and activity-aware daily precautions tailored for every household member without collecting sensitive medical records.',
          'किसी भी मेडिकल रिकॉर्ड के बिना घर के हर सदस्य की उम्र और दिनचर्या के अनुसार दैनिक सावधानियां।'
        )}
        actions={
          <PrimaryButton
            type="button"
            onClick={() => {
              if (showAddForm) {
                resetForm();
              } else {
                setShowAddForm(true);
              }
            }}
          >
            <Plus className="w-4 h-4" />
            {showAddForm ? t(lang, 'Close Form', 'बंद करें') : t(lang, 'Add Member', 'सदस्य जोड़ें')}
          </PrimaryButton>
        }
      />

      {/* Unified Household Summary Strip */}
      <SectionSurface padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--vayu-border)]">
          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Current Air Context</div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-display text-3xl font-bold font-mono-num" style={{ color: category.color }}>
                {currentAqi ?? '—'}
              </span>
              <span className="text-sm font-semibold">{category.label}</span>
            </div>
            <p className="mt-1 text-xs text-[var(--vayu-muted)]">
              {dataset?.location.name || 'Selected city'} · {standardMeta.shortName}
            </p>
          </div>

          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Best Family Outing Window</div>
            <div className="mt-2 font-display text-2xl font-bold font-mono-num">
              {bestWindow ? bestWindow.label : 'Check hourly feed'}
            </div>
            <p className="mt-1 text-xs text-[var(--vayu-muted)]">
              {bestWindow
                ? `Forecast averages ~${bestWindow.avgAqi} ${standardMeta.shortName} in daytime hours.`
                : 'Hourly forecast is currently unavailable.'}
            </p>
          </div>

          <div className="p-6">
            <div className="text-xs text-[var(--vayu-muted)]">Household Profiles</div>
            <div className="mt-2 font-display text-2xl font-bold font-mono-num">
              {members.length} {members.length === 1 ? 'Member' : 'Members'}
            </div>
            <p className="mt-1 text-xs text-[var(--vayu-muted)]">
              Stored privately in your browser only.
            </p>
          </div>
        </div>
      </SectionSurface>

      {/* Add Family Member Form */}
      {showAddForm && (
        <SectionSurface as="section">
          <form onSubmit={handleCreate} className="space-y-4">
            <h2 className="font-display text-base font-semibold tracking-tight">
              {editingMemberId ? 'Edit Household Profile' : 'Add Household Profile'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="text-xs block">
                <span className="text-[var(--vayu-muted)] block mb-1.5">Name or Nickname</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={40}
                  placeholder="e.g., Meera, Rohan, Nani"
                  className={fieldClass}
                />
              </label>

              <label className="text-xs block">
                <span className="text-[var(--vayu-muted)] block mb-1.5">Age Group</span>
                <select
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value as FamilyMember['ageGroup'])}
                  className={fieldClass}
                >
                  <option value="child">Child (0–12)</option>
                  <option value="teen">Teen (13–17)</option>
                  <option value="adult">Adult (18–59)</option>
                  <option value="older_adult">Older Adult (60+)</option>
                </select>
              </label>

              <label className="text-xs block">
                <span className="text-[var(--vayu-muted)] block mb-1.5">Typical Activity</span>
                <select
                  value={activityPreference}
                  onChange={(e) =>
                    setActivityPreference(e.target.value as FamilyMember['activityPreference'])
                  }
                  className={fieldClass}
                >
                  <option value="high_outdoor">Active outdoors / sports</option>
                  <option value="moderate_commute">Daily commute & walks</option>
                  <option value="mostly_indoors">Mostly indoors</option>
                </select>
              </label>

              <label className="text-xs block">
                <span className="text-[var(--vayu-muted)] block mb-1.5">General Precaution Level</span>
                <select
                  value={sensitivity}
                  onChange={(e) => setSensitivity(e.target.value as FamilyMember['sensitivity'])}
                  className={fieldClass}
                >
                  <option value="standard">Standard preference</option>
                  <option value="sensitive">Sensitive to dust or smoke</option>
                  <option value="extra_cautious">Extra cautious</option>
                </select>
              </label>
            </div>

            <label className="text-xs block">
              <span className="text-[var(--vayu-muted)] block mb-1.5">
                Optional Routine Note (no medical details needed)
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={100}
                placeholder="e.g., Walks to school at 7:30 AM, evening cycling"
                className={fieldClass}
              />
            </label>

            <div className="flex justify-end gap-2.5 pt-2">
              <SecondaryButton type="button" onClick={resetForm}>
                Cancel
              </SecondaryButton>
              <PrimaryButton type="submit">
                {editingMemberId ? 'Save Changes' : 'Save Profile Locally'}
              </PrimaryButton>
            </div>
          </form>
        </SectionSurface>
      )}

      {/* Household Precaution Cards */}
      {members.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No family profiles added yet"
          description="Add household members—adults, children, or older adults—to get live air-quality precautions calibrated to their daily routine."
          action={
            <PrimaryButton type="button" onClick={() => setShowAddForm(true)}>
              <Plus className="w-4 h-4" />
              Add First Member
            </PrimaryButton>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {members.map((member) => {
            const guidance = getMemberGuidance(member, category.level, bestWindow?.label || null);
            return (
              <SectionSurface
                key={member.id}
                as="article"
                padding="compact"
                className="flex flex-col justify-between gap-4 hover:border-[var(--vayu-border-strong)] transition-colors"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-[var(--vayu-elevated)] text-[var(--vayu-accent)] flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display font-semibold text-base truncate">{member.name}</h3>
                        <div className="text-xs text-[var(--vayu-muted)] truncate">
                          {AGE_LABELS[member.ageGroup]}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(member)}
                        aria-label={`Edit ${member.name}`}
                        className="p-1.5 rounded-lg text-[var(--vayu-muted)] hover:text-[var(--vayu-text)] hover:bg-[var(--vayu-elevated)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingMemberId === member.id) resetForm();
                          onRemoveMember(member.id);
                          onNotify(`Removed ${member.name} from local profiles.`, 'info');
                        }}
                        aria-label={`Remove ${member.name}`}
                        className="p-1.5 rounded-lg text-[var(--vayu-muted)] hover:text-[#EF4444] hover:bg-[var(--vayu-elevated)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="text-xs text-[var(--vayu-muted)] space-y-0.5">
                    <div>
                      {ACTIVITY_LABELS[member.activityPreference]} · {SENSITIVITY_LABELS[member.sensitivity]}
                    </div>
                    {member.notes && <div className="italic">“{member.notes}”</div>}
                  </div>

                  <div className="pt-3.5 border-t border-[var(--vayu-border)] space-y-1.5">
                    <div className="text-xs font-semibold" style={{ color: guidance.color }}>
                      Today&apos;s Guidance · {guidance.status}
                    </div>
                    <p className="text-sm leading-relaxed text-[var(--vayu-text-secondary)]">
                      {guidance.precaution}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--vayu-border)] text-xs text-[var(--vayu-muted)] flex items-start gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--vayu-accent)] shrink-0 mt-0.5" />
                  <span>{guidance.reminder}</span>
                </div>
              </SectionSurface>
            );
          })}
        </div>
      )}

      {/* Editorial Family Guide (Clean 3-column typographic strip, no extra card box) */}
      <section className="pt-6 border-t border-[var(--vayu-border)] space-y-4">
        <h2 className="font-display text-base font-semibold tracking-tight">
          Understanding Air Quality Together
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="space-y-1.5">
            <h3 className="font-semibold text-[var(--vayu-text)]">Why Children Notice Pollution Faster</h3>
            <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">
              Children breathe faster relative to body weight and play closer to ground-level dust and exhaust. Timing park visits to cleaner forecast windows lowers daily particle load.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="font-semibold text-[var(--vayu-text)]">Supporting Older Adults</h3>
            <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">
              Winter morning inversions often trap smog near sunrise. Shifting walks slightly later in the morning once winds disperse surface haze frequently reduces exposure.
            </p>
          </div>
          <div className="space-y-1.5">
            <h3 className="font-semibold text-[var(--vayu-text)]">Simple School-Day Routine</h3>
            <p className="text-xs text-[var(--vayu-muted)] leading-relaxed">
              Check the hourly planner before morning drop-offs, leave outdoor shoes at the entrance to limit road dust, and ventilate bedrooms when outdoor readings drop.
            </p>
          </div>
        </div>
      </section>

      <div className="space-y-2.5">
        <NoticeBar icon={Lock} tone="accent" title="Private on your device:">
          Family profiles live only in your browser&apos;s local storage and are never shared with Vayu Copilot unless you explicitly opt in on the Copilot screen.
        </NoticeBar>
        <NoticeBar icon={Info} title="Non-medical guidance:">
          Family Air Guardian provides everyday environmental precautions, never medical diagnoses or clinical evaluations. Consult a qualified doctor for personal health concerns.
        </NoticeBar>
      </div>
    </div>
  );
}
