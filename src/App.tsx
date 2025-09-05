import "./App.css";
import { useRef, useState, useEffect } from "react";

const baseURL = "https://api.dfns.io"; // .io for prod, .ninja for staging
const credentialName = "local"; 
const DEFAULT_ORG_ID = "or-41j1k-db209-8nd95cxxxxxxxxxx"; // your org id here for convenience
const DEFAULT_EMAIL = "yomarion@mail.co" // your email here for convenience

interface DfnsChallenge {
  challenge: string;
  allowCredentials: {
    webauthn: Array<{ id: string; type: string }>;
  };
  userVerification: UserVerificationRequirement;
  challengeIdentifier: string;
  pubKeyCredParams: any;
  user: {
    displayName: string;
    id: string;
    name: string;
  };
  attestation: string;
  excludeCredentials: Array<{ id: string; type: string }>;
  authenticatorSelection: any;
  kind: string;
}

interface LoginState {
  token?: string;
}

function signChallenge(dfnsChallenge: DfnsChallenge): Promise<any> {
  return navigator.credentials.get({
    publicKey: {
      challenge: string_to_ArrayBuffer(dfnsChallenge.challenge),
      allowCredentials: dfnsChallenge.allowCredentials.webauthn.map(({ id, type }: any) => ({
        id: base64url_decode(id),
        type: type as any,
      })),
      userVerification: dfnsChallenge.userVerification
    }
  })
    .then((browserCredential: any) => {
      return {
        challengeIdentifier: dfnsChallenge.challengeIdentifier,
        firstFactor: {
          kind: "Fido2",
          credentialAssertion: {
            credId: browserCredential.id,
            clientData: base64url_encode(browserCredential.response.clientDataJSON),
            authenticatorData: base64url_encode(browserCredential.response.authenticatorData),
            signature: base64url_encode(browserCredential.response.signature),
            userHandle: base64url_encode(browserCredential.response.userHandle),
          },
        },
      };
    });
}

function App() {
  const codeRef = useRef<HTMLInputElement>(null);
  const [registrationState, setRegistrationState] = useState<any>({});
  const handleRegister = () => {
    const code = codeRef.current?.value;
    fetch(`${baseURL}/auth/credentials/code/init`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        credentialKind: "Fido2",
      }),
    })
      .then((response) => response.json())
      .then((dfnsChallenge) => {
        return navigator.credentials.create({
          publicKey: {
            challenge: string_to_ArrayBuffer(dfnsChallenge.challenge),
            pubKeyCredParams: dfnsChallenge.pubKeyCredParams,
            rp: { name: credentialName },
            user: {
              displayName: dfnsChallenge.user.displayName,
              id: string_to_ArrayBuffer(dfnsChallenge.user.id),
              name: dfnsChallenge.user.name,
            },
            attestation: dfnsChallenge.attestation,
            excludeCredentials: dfnsChallenge.excludeCredentials.map(({ id, type }: any) => ({
              id: base64url_decode(id),
              type,
            })),
            authenticatorSelection: dfnsChallenge.authenticatorSelection,
          }
        }).then((browserCredential: any) => {
          return {
            challengeIdentifier: dfnsChallenge.challengeIdentifier,
            credentialName: credentialName,
            credentialKind: dfnsChallenge.kind,
            credentialInfo: {
              credId: browserCredential.id,
              attestationData: base64url_encode(browserCredential.response.attestationObject),
              clientData: base64url_encode(browserCredential.response.clientDataJSON),
            },
          };
        });
      })
      .then((signedChallenge) => fetch(`${baseURL}/auth/credentials/code/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signedChallenge)
      }))
      .then((response) => response.json())
    // uncomment when completed
    //  .then(setRegistrationState)
    //  .catch(setRegistrationState)
  };

  const orgIdRef = useRef(DEFAULT_ORG_ID);
  const emailRef = useRef(DEFAULT_EMAIL);
  const chainRef = useRef(null);
  const [loginState, setLoginState] = useState({} as any);
  const [walletListState, setWalletListState] = useState({});
  const [walletCreateState, setWalletCreateState] = useState({});
  //const [userActionSigChallengeDetails, setUserActionSigChallengeDetails] = useState({});
  const handleLogin = () => {
    const orgId = (orgIdRef.current as any)?.value || DEFAULT_ORG_ID;
    const email = (emailRef.current as any)?.value || DEFAULT_EMAIL;
    fetch(`${baseURL}/auth/login/init`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orgId: orgId,
        username: email,
      })
    })
      .then((response) => response.json())
      .then(signChallenge)
      .then((signedChallenge) => fetch(`${baseURL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signedChallenge),
      })).then((response) => response.json())
      .then(setLoginState)
      .catch(setLoginState)
  };


  const handleActionSigChallenge = (payload: any, method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH', path: string) => {
    return fetch(`${baseURL}/auth/action/init`, 
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginState.token}`
        },
        body: JSON.stringify({
          userActionPayload: JSON.stringify(payload),
          userActionHttpMethod: method,
          userActionHttpPath: path
        })}
    )
      .then((response) => response.json())
      .then(signChallenge)
      .then((signedChallenge) => {
        return fetch(`${baseURL}/auth/action`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${loginState.token}`
          },
          body: JSON.stringify(signedChallenge),
        })})
      .then((response) => response.json());
  }
      
  const handleCreateWallet = () => {
    const chain = (chainRef.current as any)?.value;
    const payload = {
      network: chain,
      signingKey: {
        id: (walletListState as any)[(walletListState as any).length - 1]?.signingKey?.id
      },
      tags: ["test", "auto"]
    };
    const path=`/wallets`;
    handleActionSigChallenge(payload, "POST", path)
      .then((actionAuthToken) => {
        console.log({actionAuthToken});
        return fetch(`${baseURL}${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${loginState.token}`,
            "X-DFNS-USERACTION": actionAuthToken.userAction
          },
          body: JSON.stringify(payload),
        })})
      .then((response) => response.json())
      .then(setWalletCreateState);
    //.then(setUserActionSigChallengeDetails);
    //.then(signChallenge);
  }

  useEffect(() => {
    console.debug({"loginState.token": loginState.token});
    if (!!loginState.token) {
      fetch(`${baseURL}/wallets`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginState.token}`
        }
        //});
      }).then((response) => response.json())
      //.then(console.debug)
        .then((body) => setWalletListState(body.items));
    }
  }
    , [loginState]);

  return (
    <div className="App">
    <h1>User login demo app</h1>
    <h2>1. Credential registration (Done previously)</h2>
    <div>
    <p>If not done already, you need to register on this website. Get a Credential Code from the <a rel="noreferrer" href="https://app.dfns.io/v3/settings/authentication/credentials" target="_blank">dashboard</a> (Settings &gt; Authentication &gt; Credentials)</p>
    <p><label>Enter your Credential Code: <input type="text" ref={codeRef}></input></label></p>
    <p><button onClick={handleRegister}>Register</button></p>
    <p>Current state: <small><code>{JSON.stringify(registrationState, null, 2)}</code></small></p>
    </div>

    <h2>2. User login</h2>
    <div>
    <h3>Data known to RF</h3>
    <p><label>Organization Id Code: <input type="text" ref={orgIdRef as any} defaultValue={DEFAULT_ORG_ID}></input></label></p>
    <p><label>Email address: <input type="email" ref={emailRef as any} defaultValue={DEFAULT_EMAIL}></input></label></p>
    <p><button onClick={handleLogin}>Login</button></p>
    <p>Debug - Current state: <small><code>{JSON.stringify(loginState, null, 2)}</code></small></p>
    </div>
    <h2>3. Wallets</h2>
    <div>
    <p>Current state: <small><code>{JSON.stringify(walletListState, null, 2)}</code></small></p>
    <p><label>Chain: <input type="text" ref={chainRef as any} defaultValue="Optimism"></input></label></p>
    <p><button onClick={handleCreateWallet}>Create Wallet</button></p>
    <p>Debug - Wallet creation state: <small><code>{JSON.stringify(walletCreateState, null, 2)}</code></small></p>
    </div>
    </div>
  );
}


export default App;

/* Helpers to convert challenges from Dfns format to WebAuthn format */

function base64url_decode(value: string): ArrayBuffer {
  const m = value.length % 4;
  return Uint8Array.from(
    atob(
      value
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(value.length + (m === 0 ? 0 : 4 - m), "=")
    ),
    (c) => c.charCodeAt(0)
  ).buffer;
}

function base64url_encode(buffer: ArrayBuffer): string {
  return btoa(
    Array.from(new Uint8Array(buffer), (b) => String.fromCharCode(b)).join("")
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
      .replace(/=+$/, "");
    }

function string_to_ArrayBuffer(value: string): ArrayBuffer {
  var enc = new TextEncoder();
  return enc.encode(value).buffer;
}

