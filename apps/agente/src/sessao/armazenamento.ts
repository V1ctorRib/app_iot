// Android/iOS: tokens no armazenamento seguro do sistema (Keystore/Keychain) - secao 8.
import * as SecureStore from "expo-secure-store";

export const armazenamento = {
  ler: (chave: string) => SecureStore.getItemAsync(chave),
  gravar: (chave: string, valor: string) => SecureStore.setItemAsync(chave, valor),
  apagar: (chave: string) => SecureStore.deleteItemAsync(chave),
};
