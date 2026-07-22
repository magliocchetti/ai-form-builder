import FormBuilder from '@/components/form-builder';

// The builder UI lives in a shared client component so the "new" and "edit"
// pages render the exact same editor. This page just opens it in create mode.
export default function NewFormPage() {
  return <FormBuilder mode="create" />;
}
