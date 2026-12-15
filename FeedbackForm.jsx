import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, ActivityIndicator, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from './src/shared/ThemeContext';

// Feedback submits directly to Formspree via a plain JSON POST — no Mail
// app, no exposing a real email address to the user. Formspree forwards
// each submission to the inbox configured on the form itself.
const FORMSPREE_ENDPOINT = 'https://formspree.io/f/maewqwwd';

// initialMessage / initialCategory let another screen open this form already
// filled in — used by the missing-word report, so a player taps one line and
// gets a ready-to-send message instead of being handed a blank box and asked to
// remember which words the game rejected.
// onSent fires only on a successful submit, so the caller can clear what it sent.
const FeedbackForm = ({ visible, onClose, initialMessage = '', initialCategory = 'bug', onSent = () => {} }) => {
  const [rating, setRating] = useState(5);
  const [category, setCategory] = useState(initialCategory);
  const [message, setMessage] = useState(initialMessage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const { background } = useTheme();
  // Light themes keep the original white sheet; dark themes get these overrides.
  const dark = background.isDark
    ? {
        sheet: { backgroundColor: background.cardColor },
        text: { color: background.textColor },
        inset: { backgroundColor: 'rgba(255, 255, 255, 0.08)', borderColor: 'rgba(255, 255, 255, 0.15)' },
        outline: { borderColor: 'rgba(255, 255, 255, 0.15)' },
        star: { color: 'rgba(255, 255, 255, 0.25)' },
        error: { color: '#ff6b6b' },
      }
    : {};

  // The component is mounted for the life of the screen, so useState's initial
  // value applies exactly once. Re-seed whenever it opens, or the second report
  // of the day would show the first one's words.
  React.useEffect(() => {
    if (visible) {
      setMessage(initialMessage);
      setCategory(initialCategory);
      setError('');
      setSuccess(false);
    }
  }, [visible, initialMessage, initialCategory]);

  const categories = [
    { label: 'Bug Report', value: 'bug' },
    { label: 'Feature Request', value: 'feature' },
    { label: 'Suggestion', value: 'suggestion' },
    { label: 'Other', value: 'other' },
  ];

  const handleSubmit = async () => {
    if (!message.trim()) {
      setError('Please enter a message');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const categoryLabel = categories.find((c) => c.value === category)?.label || category;

      const response = await fetch(FORMSPREE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          subject: `WordFury Feedback - ${categoryLabel} (${rating}/5)`,
          rating: `${rating}/5`,
          category: categoryLabel,
          message: message.trim(),
          platform: Platform.OS,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const detail = data?.errors?.map((e) => e.message).join(', ');
        throw new Error(detail || 'Could not send feedback. Please try again.');
      }

      setSuccess(true);
      onSent();
      setTimeout(() => {
        setMessage('');
        setRating(5);
        setCategory('bug');
        setSuccess(false);
        onClose();
      }, 1200);
    } catch (err) {
      setError(err.message || 'Could not send feedback. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.container, dark.sheet]}>
          <Text style={[styles.title, dark.text]}>Send Feedback</Text>

          {success ? (
            <View style={styles.successContainer}>
              <Text style={styles.successText}>✓ Feedback sent!</Text>
            </View>
          ) : (
            <ScrollView
              style={styles.form}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Rating */}
              <Text style={[styles.label, dark.text]}>How would you rate your experience?</Text>
              <View style={styles.ratingContainer}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity key={star} onPress={() => setRating(star)} style={styles.starButton}>
                    <Text style={[styles.star, dark.star, rating >= star && styles.starFilled]}>★</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Category */}
              <Text style={[styles.label, dark.text]}>Category</Text>
              <View style={styles.categoryGrid}>
                {categories.map((cat) => (
                  <TouchableOpacity
                    key={cat.value}
                    style={[
                      styles.categoryButton,
                      dark.inset,
                      category === cat.value && styles.categoryButtonActive,
                    ]}
                    onPress={() => setCategory(cat.value)}
                  >
                    <Text
                      style={[
                        styles.categoryButtonText,
                        dark.text,
                        category === cat.value && styles.categoryButtonTextActive,
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Message */}
              <Text style={[styles.label, dark.text]}>Message</Text>
              <TextInput
                style={[styles.input, dark.outline, dark.text]}
                placeholder="Tell us what you think..."
                placeholderTextColor="#999"
                multiline
                numberOfLines={6}
                value={message}
                onChangeText={setMessage}
              />

              {error && <Text style={[styles.error, dark.error]}>{error}</Text>}

              {/* Buttons */}
              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={[styles.cancelButton, dark.inset]}
                  onPress={onClose}
                  disabled={loading}
                >
                  <Text style={[styles.cancelButtonText, dark.text]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitButton, loading && styles.submitButtonDisabled]}
                  onPress={handleSubmit}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.submitButtonText}>Send Feedback</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 40,
    maxHeight: '90%',
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    paddingTop: 20,
    paddingBottom: 10,
    paddingHorizontal: 20,
    textAlign: 'center',
  },
  form: {
    paddingHorizontal: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 20,
    marginBottom: 12,
    color: '#333',
  },
  ratingContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  starButton: {
    padding: 4,
  },
  star: {
    fontSize: 36,
    color: '#ddd',
  },
  starFilled: {
    color: '#FFD700',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  categoryButton: {
    flex: 1,
    minWidth: '48%',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#f5f5f5',
  },
  categoryButtonActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  categoryButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#666',
    textAlign: 'center',
  },
  categoryButtonTextActive: {
    color: '#fff',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: '#000',
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  error: {
    color: '#d32f2f',
    fontSize: 12,
    marginBottom: 12,
  },
  successContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  successText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#4caf50',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 24,
    marginBottom: 20,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#f5f5f5',
  },
  cancelButtonText: {
    color: '#333',
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 14,
  },
  submitButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#007AFF',
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#fff',
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 14,
  },
});

export default FeedbackForm;
