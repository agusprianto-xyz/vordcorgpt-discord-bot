import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type ModalSubmitInteraction } from "discord.js";

export interface FormField {
  id: string;
  /** Maksimal 45 karakter. */
  label: string;
  paragraph?: boolean;
  required?: boolean;
  maxLength: number;
  placeholder?: string;
}

/** Membuat form (modal) Discord. `title` maksimal 45 karakter, maksimal 5 isian. */
export function buildModal(customId: string, title: string, fields: readonly FormField[]): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addLabelComponents(
      ...fields.map((f) => {
        const input = new TextInputBuilder()
          .setCustomId(f.id)
          .setStyle(f.paragraph ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(f.required ?? true)
          .setMaxLength(f.maxLength);
        if (f.placeholder) input.setPlaceholder(f.placeholder);
        return new LabelBuilder().setLabel(f.label).setTextInputComponent(input);
      })
    );
}

export function readField(interaction: ModalSubmitInteraction, id: string): string {
  return interaction.fields.getTextInputValue(id).trim();
}
