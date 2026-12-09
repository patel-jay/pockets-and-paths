import { fetchFromApp, readApiJson, requestFailedMessage } from '../api-response';

type GraphQLErrorResponse = {
  message: string;
  extensions?: { code?: string };
};

type GraphQLResponse<T> = {
  data?: T;
  errors?: GraphQLErrorResponse[];
};

export type TypedOperation<TData, TVariables extends object | undefined = undefined> = {
  query: string;
  _result?: TData;
  _variables?: TVariables;
};

export function defineOperation<TData, TVariables extends object | undefined = undefined>(
  query: string,
): TypedOperation<TData, TVariables> {
  return { query };
}

export async function graphqlRequest<TData, TVariables extends object | undefined>(
  operation: TypedOperation<TData, TVariables>,
  ...[variables]: TVariables extends undefined ? [] : [variables: TVariables]
): Promise<TData> {
  const response = await fetchFromApp('/graphql', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: operation.query, variables }),
  });

  if (response.status === 401) throw new Error('Please sign in again to continue.');
  if (!response.ok) throw new Error(requestFailedMessage);

  const result = await readApiJson<GraphQLResponse<TData>>(response);
  if (result.errors?.length) {
    const messages = result.errors
      .filter((error) =>
        ['BAD_USER_INPUT', 'FORBIDDEN', 'NOT_FOUND'].includes(error.extensions?.code ?? ''),
      )
      .map((error) => error.message);
    throw new Error(messages.join(' ') || requestFailedMessage);
  }
  if (!result.data) throw new Error(requestFailedMessage);

  return result.data;
}
