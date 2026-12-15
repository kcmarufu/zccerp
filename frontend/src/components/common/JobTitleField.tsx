/**
 * Job title / position input: pick a common title from the list (grouped,
 * searchable) or type any other title. The value is always plain text.
 */
import React from 'react';
import { Autocomplete, TextField, TextFieldProps } from '@mui/material';
import { JOB_TITLES } from '../../utils/jobTitles';

type Props = {
  value: string | null | undefined;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  maxLength?: number;
  size?: 'small' | 'medium';
  helperText?: React.ReactNode;
  onBlur?: () => void;
  textFieldProps?: Partial<TextFieldProps>;
};

const options = JOB_TITLES.map((t) => t.title);
const groupOf = new Map(JOB_TITLES.map((t) => [t.title, t.group]));

const JobTitleField: React.FC<Props> = ({
  value, onChange, label, placeholder = 'Choose or type a position', maxLength = 255, size = 'small',
  helperText, onBlur, textFieldProps,
}) => (
  <Autocomplete
    freeSolo
    autoHighlight={false}
    options={options}
    groupBy={(o) => groupOf.get(o) || 'Other'}
    value={value ?? ''}
    inputValue={value ?? ''}
    onInputChange={(_, v, reason) => {
      // MUI clears the input on 'reset' when the value is set from outside; keep ours.
      if (reason !== 'reset' || v) onChange(v.slice(0, maxLength));
    }}
    onChange={(_, v) => onChange(typeof v === 'string' ? v.slice(0, maxLength) : '')}
    onBlur={onBlur}
    renderInput={(params) => (
      <TextField
        {...params}
        {...textFieldProps}
        label={label}
        placeholder={placeholder}
        size={size}
        fullWidth
        helperText={helperText}
        inputProps={{ ...params.inputProps, maxLength }}
      />
    )}
  />
);

export default JobTitleField;
