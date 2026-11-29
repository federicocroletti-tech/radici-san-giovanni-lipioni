import '@angular/compiler';

import { Injector, runInInjectionContext } from '@angular/core';
import { ChatbotUiService } from '../../../core/services/chatbot-ui.service';
import { LanguageService } from '../../../core/services/language.service';
import { HeaderComponent } from './header.component';

describe('HeaderComponent', () => {
  it('opens the chatbot and closes the mobile navigation', () => {
    const chatbotUi = { open: vi.fn() };
    const injector = Injector.create({
      providers: [
        { provide: ChatbotUiService, useValue: chatbotUi },
        { provide: LanguageService, useValue: { t: (key: string) => key } },
      ],
    });
    const component = runInInjectionContext(injector, () => new HeaderComponent());
    component.menuOpen.set(true);

    component.openChat();

    expect(chatbotUi.open).toHaveBeenCalledOnce();
    expect(component.menuOpen()).toBe(false);
  });
});
