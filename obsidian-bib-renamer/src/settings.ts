import { App, PluginSettingTab, Setting, SettingDefinitionItem } from 'obsidian';
import type BibRenamerPlugin from './main';
import { NamingTemplate, TEMPLATE_VARIABLES, DEFAULT_TEMPLATES, PluginSettings } from './types';

type SettingsKey = keyof PluginSettings;

function templateVariablesDesc(): string {
  return 'Variables : ' + TEMPLATE_VARIABLES.map((v) => v.name).join(', ');
}

export class BibRenamerSettingTab extends PluginSettingTab {
  plugin: BibRenamerPlugin;

  constructor(app: App, plugin: BibRenamerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** Obsidian 1.13+: declarative settings (searchable). display() is skipped. */
  getSettingDefinitions(): SettingDefinitionItem<SettingsKey>[] {
    const activeTemplate =
      this.plugin.settings.templates.find(
        (t) => t.id === this.plugin.settings.activeTemplateId
      ) ?? this.plugin.settings.templates[0];

    const templateOptions: Record<string, string> = {};
    for (const tpl of this.plugin.settings.templates) {
      templateOptions[tpl.id] = tpl.name;
    }

    return [
      {
        type: 'group',
        heading: 'Modèles de renommage',
        items: [
          {
            name: 'Modèle actif',
            desc: 'Modèle appliqué par défaut lors du renommage',
            render: (setting) => {
              setting.addDropdown((dropdown) => {
                for (const [id, name] of Object.entries(templateOptions)) {
                  dropdown.addOption(id, name);
                }
                dropdown.setValue(activeTemplate.id);
                dropdown.onChange(async (val) => {
                  this.plugin.settings.activeTemplateId = val;
                  await this.plugin.saveSettings();
                  this.update();
                });
              });
            },
          },
          {
            name: `Motif du modèle : ${activeTemplate.name}`,
            desc: templateVariablesDesc(),
            render: (setting) => {
              setting.addText((text) => {
                text
                  .setPlaceholder('{auteur-nom} {auteur-prenom} - {titre} ({date}) [{editeur}]')
                  .setValue(activeTemplate.pattern)
                  .onChange(async (val) => {
                    activeTemplate.pattern = val;
                    await this.plugin.saveSettings();
                  });
                text.inputEl.addClass('bib-renamer-pattern-input');
              });
            },
          },
          {
            name: 'Ajouter un nouveau modèle',
            render: (setting) => {
              let newTemplateName = '';
              setting.addText((text) => {
                text.setPlaceholder('Ex: Format Archives').onChange((val) => {
                  newTemplateName = val;
                });
              });
              setting.addButton((btn) => {
                btn.setButtonText('+ Ajouter').onClick(async () => {
                  if (!newTemplateName.trim()) return;
                  const newTpl: NamingTemplate = {
                    id: `custom_${Date.now()}`,
                    name: newTemplateName.trim(),
                    pattern: '{auteur-nom} {auteur-prenom} - {titre} ({date})',
                    is_default: false,
                  };
                  this.plugin.settings.templates.push(newTpl);
                  this.plugin.settings.activeTemplateId = newTpl.id;
                  await this.plugin.saveSettings();
                  this.update();
                });
              });
            },
          },
          {
            name: 'Réinitialiser les modèles par défaut',
            render: (setting) => {
              setting.addButton((btn) => {
                btn.setButtonText('Réinitialiser').onClick(async () => {
                  this.plugin.settings.templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
                  this.plugin.settings.activeTemplateId = 'default';
                  await this.plugin.saveSettings();
                  this.update();
                });
              });
            },
          },
        ],
      },
      {
        type: 'group',
        heading: 'Sources de métadonnées',
        items: [
          {
            name: 'OpenLibrary',
            desc: 'Recherche par ISBN et recherche bibliographique (gratuit, sans clé)',
            control: { type: 'toggle', key: 'enableOpenLibrary' },
          },
          {
            name: 'BNF (Bibliothèque nationale de France)',
            desc: 'Catalogue officiel français pour les ISBN francophones (gratuit, sans clé)',
            control: { type: 'toggle', key: 'enableBnf' },
          },
          {
            name: 'Amazon',
            desc: 'Recherche de fiches produits par ISBN (Amazon.fr / Amazon.com)',
            control: { type: 'toggle', key: 'enableAmazon' },
          },
          {
            name: 'Crossref',
            desc: 'Recherche par DOI et articles académiques (gratuit, sans clé)',
            control: { type: 'toggle', key: 'enableCrossref' },
          },
          {
            name: 'Google Books',
            desc: 'Recherche Google Books (clé API optionnelle)',
            render: (setting) => {
              setting.addToggle((toggle) => {
                toggle
                  .setValue(this.plugin.settings.enableGoogleBooks)
                  .onChange(async (val) => {
                    this.plugin.settings.enableGoogleBooks = val;
                    await this.plugin.saveSettings();
                    this.refreshDomState();
                  });
              });
            },
          },
          {
            name: 'Clé API Google Books',
            desc: 'Clé API Google Cloud Console',
            visible: () => this.plugin.settings.enableGoogleBooks,
            render: (setting) => {
              setting.addText((text) => {
                text
                  .setPlaceholder('AIza...')
                  .setValue(this.plugin.settings.googleBooksApiKey)
                  .onChange(async (val) => {
                    this.plugin.settings.googleBooksApiKey = val;
                    await this.plugin.saveSettings();
                  });
                text.inputEl.type = 'password';
              });
            },
          },
        ],
      },
      {
        type: 'group',
        heading: 'Notes de lecture associées',
        items: [
          {
            name: 'Dossier des notes de lecture',
            desc: 'Dossier de destination (laisser vide pour créer à côté du fichier)',
            control: {
              type: 'text',
              key: 'readingNotesFolder',
              placeholder: 'Notes/Lectures',
            },
          },
        ],
      },
    ];
  }

  /** Obsidian &lt; 1.13: imperative fallback. */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // ─── Section Templates ───────────────────────────────────────────────
    new Setting(containerEl).setName('Modèles de renommage').setHeading();

    const activeTemplate =
      this.plugin.settings.templates.find(
        (t) => t.id === this.plugin.settings.activeTemplateId
      ) ?? this.plugin.settings.templates[0];

    new Setting(containerEl)
      .setName('Modèle actif')
      .setDesc('Modèle appliqué par défaut lors du renommage')
      .addDropdown((dropdown) => {
        this.plugin.settings.templates.forEach((tpl) => {
          dropdown.addOption(tpl.id, tpl.name);
        });
        dropdown.setValue(activeTemplate.id);
        dropdown.onChange(async (val) => {
          this.plugin.settings.activeTemplateId = val;
          await this.plugin.saveSettings();
          this.display();
        });
      });

    new Setting(containerEl)
      .setName(`Motif du modèle : ${activeTemplate.name}`)
      .setDesc(templateVariablesDesc())
      .addText((text) => {
        text
          .setPlaceholder('{auteur-nom} {auteur-prenom} - {titre} ({date}) [{editeur}]')
          .setValue(activeTemplate.pattern)
          .onChange(async (val) => {
            activeTemplate.pattern = val;
            await this.plugin.saveSettings();
          });
        text.inputEl.addClass('bib-renamer-pattern-input');
      });

    let newTemplateName = '';
    new Setting(containerEl)
      .setName('Ajouter un nouveau modèle')
      .addText((text) => {
        text.setPlaceholder('Ex: Format Archives').onChange((val) => {
          newTemplateName = val;
        });
      })
      .addButton((btn) => {
        btn.setButtonText('+ Ajouter').onClick(async () => {
          if (!newTemplateName.trim()) return;
          const newTpl: NamingTemplate = {
            id: `custom_${Date.now()}`,
            name: newTemplateName.trim(),
            pattern: '{auteur-nom} {auteur-prenom} - {titre} ({date})',
            is_default: false,
          };
          this.plugin.settings.templates.push(newTpl);
          this.plugin.settings.activeTemplateId = newTpl.id;
          await this.plugin.saveSettings();
          this.display();
        });
      });

    new Setting(containerEl)
      .setName('Réinitialiser les modèles par défaut')
      .addButton((btn) => {
        btn.setButtonText('Réinitialiser').onClick(async () => {
          this.plugin.settings.templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
          this.plugin.settings.activeTemplateId = 'default';
          await this.plugin.saveSettings();
          this.display();
        });
      });

    // ─── Section APIs ────────────────────────────────────────────────────
    new Setting(containerEl).setName('Sources de métadonnées').setHeading();

    new Setting(containerEl)
      .setName('OpenLibrary')
      .setDesc('Recherche par ISBN et recherche bibliographique (gratuit, sans clé)')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.enableOpenLibrary)
          .onChange(async (val) => {
            this.plugin.settings.enableOpenLibrary = val;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName('BNF (Bibliothèque nationale de France)')
      .setDesc('Catalogue officiel français pour les ISBN francophones (gratuit, sans clé)')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.enableBnf)
          .onChange(async (val) => {
            this.plugin.settings.enableBnf = val;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName('Amazon')
      .setDesc('Recherche de fiches produits par ISBN (Amazon.fr / Amazon.com)')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.enableAmazon)
          .onChange(async (val) => {
            this.plugin.settings.enableAmazon = val;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName('Crossref')
      .setDesc('Recherche par DOI et articles académiques (gratuit, sans clé)')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.enableCrossref)
          .onChange(async (val) => {
            this.plugin.settings.enableCrossref = val;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName('Google Books')
      .setDesc('Recherche Google Books (clé API optionnelle)')
      .addToggle((toggle) => {
        toggle
          .setValue(this.plugin.settings.enableGoogleBooks)
          .onChange(async (val) => {
            this.plugin.settings.enableGoogleBooks = val;
            await this.plugin.saveSettings();
            this.display();
          });
      });

    if (this.plugin.settings.enableGoogleBooks) {
      new Setting(containerEl)
        .setName('Clé API Google Books')
        .setDesc('Clé API Google Cloud Console')
        .addText((text) => {
          text
            .setPlaceholder('AIza...')
            .setValue(this.plugin.settings.googleBooksApiKey)
            .onChange(async (val) => {
              this.plugin.settings.googleBooksApiKey = val;
              await this.plugin.saveSettings();
            });
          text.inputEl.type = 'password';
        });
    }

    // ─── Section Notes de Lecture ─────────────────────────────────────────
    new Setting(containerEl).setName('Notes de lecture associées').setHeading();

    new Setting(containerEl)
      .setName('Dossier des notes de lecture')
      .setDesc('Dossier de destination (laisser vide pour créer à côté du fichier)')
      .addText((text) => {
        text
          .setPlaceholder('Notes/Lectures')
          .setValue(this.plugin.settings.readingNotesFolder)
          .onChange(async (val) => {
            this.plugin.settings.readingNotesFolder = val.trim();
            await this.plugin.saveSettings();
          });
      });
  }
}
